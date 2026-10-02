import fs from 'node:fs';
import path from 'node:path';
import { runSigningWorker } from './src/services/signingWorkerClient.js';
import { placementToPdfRect } from './src/services/pdfPlacement.js';

const [pdfPath, pfxPath, imagePath, outputPath] = process.argv.slice(2);
if (![pdfPath, pfxPath, imagePath, outputPath].every(Boolean) || !process.env.SAMPLE_PFX_PASSWORD) {
  throw new Error('Supply PDF, PFX, signature PNG and output paths; set SAMPLE_PFX_PASSWORD locally.');
}
const pdf = fs.readFileSync(pdfPath);
const rect = await placementToPdfRect(pdf, { pageIndex: 0, x: 100, y: 100, width: 160, height: 120 });
const result = await runSigningWorker({
  pdfBytes: pdf, pfxBytes: fs.readFileSync(pfxPath), pfxPassword: Buffer.from(process.env.SAMPLE_PFX_PASSWORD),
  fieldName: 'SampleSignature', pageIndex: 0, rect,
  appearance: { template: 'O1', imageBase64: fs.readFileSync(imagePath).toString('base64') },
});
fs.writeFileSync(path.resolve(outputPath), result.signedPdfBytes);
console.log('Signed sample created.');
