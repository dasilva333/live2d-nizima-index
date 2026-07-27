import os
import sys

# Dynamic NVIDIA CUDA & cuDNN DLL injection for Python under Windows
import site
paths_to_add = []
for base_path in site.getsitepackages():
    nvidia_root = os.path.join(base_path, 'nvidia')
    if os.path.isdir(nvidia_root):
        for folder in os.listdir(nvidia_root):
            bin_dir = os.path.join(nvidia_root, folder, 'bin')
            if os.path.isdir(bin_dir):
                paths_to_add.append(bin_dir)

cuda_x64_bin = r"C:\Program Files\NVIDIA GPU Computing Toolkit\CUDA\v13.1\bin\x64"
if os.path.isdir(cuda_x64_bin):
    paths_to_add.append(cuda_x64_bin)

if paths_to_add:
    os.environ["PATH"] = ";".join(paths_to_add) + ";" + os.environ.get("PATH", "")

import time
import json
import numpy as np
import pandas as pd
import onnxruntime as rt
import huggingface_hub
from PIL import Image

INDEX_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
THUMBNAILS_DIR = os.path.join(INDEX_DIR, 'thumbnails')
TAGS_CACHE_PATH = os.path.join(INDEX_DIR, 'tags_cache.json')

MODEL_REPO = "SmilingWolf/wd-vit-large-tagger-v3"
MODEL_FILENAME = "model.onnx"
LABEL_FILENAME = "selected_tags.csv"

SCORE_GENERAL_THRESH = 0.35
SCORE_CHARACTER_THRESH = 0.85
BATCH_SIZE = 16  # Tensor batch size for CUDA GPU parallel inference

kaomojis = [
    "0_0", "(o)_(o)", "+_+", "+_-", "._.", "<o>_<o>", "<|>_<|>", "=_=",
    ">_<", "3_3", "6_9", ">_o", "@_@", "^_^", "o_o", "u_u", "x_x", "|_|", "||_||",
]

def load_labels(dataframe) -> tuple:
    name_series = dataframe["name"]
    name_series = name_series.map(
        lambda x: x.replace("_", " ") if x not in kaomojis else x
    )
    tag_names = name_series.tolist()
    rating_indexes = list(np.where(dataframe["category"] == 9)[0])
    general_indexes = list(np.where(dataframe["category"] == 0)[0])
    character_indexes = list(np.where(dataframe["category"] == 4)[0])
    return tag_names, rating_indexes, general_indexes, character_indexes

class WDImageTaggerBatch:
    def __init__(self):
        print(f"[Tagger] Loading WD-Tagger ONNX model ({MODEL_REPO})...")
        csv_path = huggingface_hub.hf_hub_download(MODEL_REPO, LABEL_FILENAME)
        model_path = huggingface_hub.hf_hub_download(MODEL_REPO, MODEL_FILENAME)
        
        tags_df = pd.read_csv(csv_path)
        self.tag_names, self.rating_indexes, self.general_indexes, self.character_indexes = load_labels(tags_df)
        
        print("[Tagger] ONNX Providers available:", rt.get_available_providers())
        self.session = rt.InferenceSession(model_path, providers=['CUDAExecutionProvider', 'CPUExecutionProvider'])
        print("[Tagger] Active ONNX Provider:", self.session.get_providers())
        
        _, height, width, _ = self.session.get_inputs()[0].shape
        self.target_size = height

    def prepare_image(self, image_path):
        try:
            with Image.open(image_path) as image:
                if image.mode == 'RGBA':
                    canvas = Image.new("RGBA", image.size, (255, 255, 255))
                    canvas.alpha_composite(image)
                    image = canvas.convert("RGB")
                else:
                    image = image.convert("RGB")

                w, h = image.size
                max_dim = max(w, h)
                pad_left = (max_dim - w) // 2
                pad_top = (max_dim - h) // 2

                padded_image = Image.new("RGB", (max_dim, max_dim), (255, 255, 255))
                padded_image.paste(image, (pad_left, pad_top))

                if max_dim != self.target_size:
                    padded_image = padded_image.resize((self.target_size, self.target_size), Image.Resampling.BICUBIC)

                image_array = np.asarray(padded_image, dtype=np.float32)
                image_array = image_array[:, :, ::-1] # BGR
                return image_array
        except Exception as e:
            return None

    def tag_batch(self, image_paths):
        valid_indices = []
        preprocessed_list = []

        for idx, img_path in enumerate(image_paths):
            arr = self.prepare_image(img_path)
            if arr is not None:
                valid_indices.append(idx)
                preprocessed_list.append(arr)

        if not preprocessed_list:
            return {}

        # Stack into batch tensor (B, H, W, C)
        batch_tensor = np.array(preprocessed_list, dtype=np.float32)

        input_name = self.session.get_inputs()[0].name
        label_name = self.session.get_outputs()[0].name

        # CUDA Batch Inference on Tensor Cores
        preds = self.session.run([label_name], {input_name: batch_tensor})[0]

        results = {}
        for b_idx, orig_idx in enumerate(valid_indices):
            pred_row = preds[b_idx]
            labels = list(zip(self.tag_names, pred_row.astype(float)))

            char_tags = [labels[i] for i in self.character_indexes if labels[i][1] >= SCORE_CHARACTER_THRESH]
            char_tags.sort(key=lambda x: x[1], reverse=True)

            general_tags = [labels[i] for i in self.general_indexes if labels[i][1] >= SCORE_GENERAL_THRESH]
            general_tags.sort(key=lambda x: x[1], reverse=True)

            sorted_tags = [item[0] for item in char_tags] + [item[0] for item in general_tags]
            
            img_path = image_paths[orig_idx]
            model_id = os.path.splitext(os.path.basename(img_path))[0]
            results[model_id] = sorted_tags

        return results

def run_nizima_tagging():
    print("=" * 60)
    print(f"NIZIMA LIVE2D ARCHIVE - BATCH CUDA TAGGING (BATCH SIZE = {BATCH_SIZE})")
    print(f"THUMBNAILS: {THUMBNAILS_DIR}")
    print("=" * 60)

    if not os.path.exists(THUMBNAILS_DIR):
        print(f"ERROR: Directory not found: {THUMBNAILS_DIR}")
        return

    png_files = [f for f in os.listdir(THUMBNAILS_DIR) if f.endswith('.png')]
    print(f"Found {len(png_files)} rendered thumbnails.")

    if len(png_files) == 0:
        print("No PNG thumbnails found.")
        return

    tags_cache = {}
    if os.path.exists(TAGS_CACHE_PATH):
        try:
            with open(TAGS_CACHE_PATH, 'r', encoding='utf-8') as f:
                tags_cache = json.load(f)
        except:
            tags_cache = {}

    # Filter out already tagged models
    pending_files = [f for f in png_files if os.path.splitext(f)[0] not in tags_cache]
    print(f"Pending untagged models: {len(pending_files)}")

    if len(pending_files) == 0:
        print("All thumbnails are already tagged in cache!")
        return

    tagger = WDImageTaggerBatch()

    start_time = time.time()
    processed_count = 0

    # Chunk pending files into batches
    for i in range(0, len(pending_files), BATCH_SIZE):
        batch_filenames = pending_files[i:i + BATCH_SIZE]
        batch_paths = [os.path.join(THUMBNAILS_DIR, f) for f in batch_filenames]

        b_start = time.time()
        batch_results = tagger.tag_batch(batch_paths)
        b_elapsed = time.time() - b_start

        for model_id, tags in batch_results.items():
            tags_cache[model_id] = tags
            processed_count += 1

        rate = len(batch_results) / (b_elapsed if b_elapsed > 0 else 0.001)
        print(f"  [{processed_count}/{len(pending_files)}] Processed batch of {len(batch_results)} images in {b_elapsed:.2f}s ({rate:.1f} img/sec)")

    total_time = time.time() - start_time
    avg_rate = processed_count / (total_time if total_time > 0 else 0.001)

    with open(TAGS_CACHE_PATH, 'w', encoding='utf-8') as f:
        json.dump(tags_cache, f, indent=2, ensure_ascii=False)

    print("\n" + "=" * 60)
    print(f"BATCH CUDA TAGGING COMPLETE!")
    print(f"  Processed {processed_count} images in {total_time:.2f}s (Average Speed: {avg_rate:.1f} img/sec)")
    print(f"  Total Tagged in Cache: {len(tags_cache)}")
    print(f"  Saved to: {TAGS_CACHE_PATH}")
    print("=" * 60)

if __name__ == '__main__':
    run_nizima_tagging()
