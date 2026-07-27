import fs from 'fs';
import path from 'path';

const BASE_NIZIMA_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\nizima';
const INDEX_DIR = 'C:\\Users\\h4rdc\\Documents\\Github\\coding-agent\\VRMs\\live2d-nizima-index';

const COLLECTIONS = [
    { name: 'Initial Batch', path: path.join(BASE_NIZIMA_DIR, 'unpacked') },
    { name: 'Richard Collection', path: path.join(BASE_NIZIMA_DIR, 'richard_collection', 'unpacked') },
    { name: 'Kyo Collection', path: path.join(BASE_NIZIMA_DIR, 'kyo_collection', 'unpacked') },
    { name: 'Shinobu Collection', path: path.join(BASE_NIZIMA_DIR, 'shinobu_collection', 'unpacked') },
    { name: 'Nana Collection', path: path.join(BASE_NIZIMA_DIR, 'nana_collection', 'unpacked') }
];

function findModel3Recursive(dir) {
    try {
        const entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries) {
            if (entry.isFile() && entry.name.endsWith('.model3.json')) {
                return path.join(dir, entry.name);
            }
        }
        for (const entry of entries) {
            if (entry.isDirectory()) {
                const res = findModel3Recursive(path.join(dir, entry.name));
                if (res) return res;
            }
        }
    } catch (e) {}
    return null;
}

function parseModelDetails(model3Path) {
    try {
        const content = fs.readFileSync(model3Path, 'utf-8');
        const json = JSON.parse(content);
        const fileRefs = json.FileReferences || {};

        let motionCount = 0;
        if (fileRefs.Motions) {
            for (const group of Object.keys(fileRefs.Motions)) {
                motionCount += (fileRefs.Motions[group] || []).length;
            }
        }

        const textures = fileRefs.Textures || [];
        const mocFile = fileRefs.Moc || '';
        const physicsFile = fileRefs.Physics || '';
        const cdiFile = fileRefs.DisplayInfo || '';

        return {
            version: json.Version || 3,
            mocFile,
            texturesCount: textures.length,
            textures,
            motionCount,
            physicsFile,
            cdiFile
        };
    } catch (e) {
        return { version: 3, mocFile: '', texturesCount: 0, textures: [], motionCount: 0 };
    }
}

async function main() {
    console.log('🚀 Scanning 307 Live2D Models to build catalog index...');

    const characterList = [];
    const fileMap = {};

    let processedCount = 0;

    for (const col of COLLECTIONS) {
        if (!fs.existsSync(col.path)) continue;
        const folders = fs.readdirSync(col.path, { withFileTypes: true }).filter(d => d.isDirectory());

        for (const f of folders) {
            const folderPath = path.join(col.path, f.name);
            const model3Path = findModel3Recursive(folderPath);

            if (model3Path) {
                const relativeModel3 = path.relative(BASE_NIZIMA_DIR, model3Path).replace(/\\/g, '/');
                const details = parseModelDetails(model3Path);

                const itemIdMatch = f.name.match(/(\d+)/);
                const itemId = itemIdMatch ? itemIdMatch[1] : f.name;

                const modelEntry = {
                    id: f.name,
                    itemId: itemId,
                    name: `Nizima Item #${itemId}`,
                    collection: col.name,
                    model3Path: relativeModel3,
                    mocFile: details.mocFile,
                    texturesCount: details.texturesCount,
                    motionCount: details.motionCount,
                    version: details.version
                };

                characterList.push(modelEntry);
                fileMap[f.name] = {
                    model3Path: relativeModel3,
                    textures: details.textures,
                    mocFile: details.mocFile
                };
                processedCount++;
            }
        }
    }

    console.log(`✅ Processed ${processedCount} models.`);

    // Write character_list.json and file_map.json
    fs.writeFileSync(path.join(INDEX_DIR, 'character_list.json'), JSON.stringify(characterList, null, 2), 'utf-8');
    fs.writeFileSync(path.join(INDEX_DIR, 'file_map.json'), JSON.stringify(fileMap, null, 2), 'utf-8');

    console.log(`💾 Generated 'character_list.json' and 'file_map.json' in ${INDEX_DIR}`);
}

main();
