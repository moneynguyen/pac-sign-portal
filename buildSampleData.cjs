const fs = require('fs');
const path = require('path');

const samplePath = path.join(__dirname, 'sample', 'Weekly report week 27, 2026 - All Sales [2].pdf');
const dataDir = path.join(__dirname, 'src', 'data');
const targetPath = path.join(dataDir, 'samplePdfData.ts');

if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const fileBuffer = fs.readFileSync(samplePath);
const base64Str = fileBuffer.toString('base64');

const tsContent = `// Base64 encoded sample PDF for 1-click offline demo testing
export const SAMPLE_PDF_BASE64 = "${base64Str}";
`;

fs.writeFileSync(targetPath, tsContent);
console.log('Successfully generated samplePdfData.ts with size:', base64Str.length, 'chars');
