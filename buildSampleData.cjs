const fs = require('fs');
const path = require('path');

const samplePath = process.argv[2];
if (!samplePath) throw new Error('Usage: node buildSampleData.cjs <sample.pdf>');
const dataDir = path.join(__dirname, 'src', 'data');
const targetPath = path.join(dataDir, 'samplePdfData.ts');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const fileBuffer = fs.readFileSync(samplePath);
const base64Str = fileBuffer.toString('base64');

const tsContent = `// Base64 encoded sample PDF for 1-click offline demo testing
export const SAMPLE_PDF_BASE64 = "${base64Str}";
export const SAMPLE_PDF_FILENAME = ${JSON.stringify(path.basename(samplePath))};
`;

fs.writeFileSync(targetPath, tsContent);
console.log('Successfully generated samplePdfData.ts with size:', base64Str.length, 'chars');
