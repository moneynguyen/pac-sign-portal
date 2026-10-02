"""Render synthetic signed PDFs for local visual QA (no user signing assets)."""
from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path

import pypdfium2 as pdfium
from pyhanko.pdf_utils.generic import NumberObject, StreamObject
from PIL import Image, ImageDraw
from pyhanko.pdf_utils.incremental_writer import IncrementalPdfFileWriter
from fixtures import TEST_PASSWORD, make_test_identity, make_unsigned_pdf
from test_incremental_signing import signature_png
from pac_signing_worker.pkcs12 import load_signer
from pac_signing_worker.signing import append_signature

target = Path('tmp/pdfs/appearance-qa')
target.mkdir(parents=True, exist_ok=True)
signer = load_signer(make_test_identity()[0], TEST_PASSWORD)
for angle in (0, 90, 180, 270):
    writer = IncrementalPdfFileWriter(BytesIO(make_unsigned_pdf()))
    page_ref, _ = writer.find_page_for_modification(0)
    page_ref.get_object()['/Rotate'] = NumberObject(angle)
    writer.mark_update(page_ref)
    stream = BytesIO()
    writer.write(stream)
    rect = (100, 100, 208, 244) if angle in (90, 270) else (100, 100, 244, 208)
    signed = append_signature(stream.getvalue(), signer, 'Synthetic', rect, template='O2', image_bytes=signature_png(), display_name='Nguyễn Minh Ánh', signing_time=datetime(2026, 10, 1, 9, 30, tzinfo=timezone.utc))
    (target / f'rotation-{angle}.pdf').write_bytes(signed)
    document = pdfium.PdfDocument(signed)
    document.init_forms()
    image = document[0].render(scale=2, draw_annots=True).to_pil()
    image.save(target / f'rotation-{angle}.png')
    document.close()
print(target.resolve())

# Existing opaque white image on a colored page: both old and new imports must work.
source = Image.new('RGB', (400, 300), 'white')
draw = ImageDraw.Draw(source)
draw.line([(60, 180), (150, 70), (120, 180), (290, 95), (210, 190), (350, 130)], fill=(20, 80, 150), width=5)
data = BytesIO()
source.save(data, format='PNG')
writer = IncrementalPdfFileWriter(BytesIO(make_unsigned_pdf()))
page_ref, _ = writer.find_page_for_modification(0)
page_ref.get_object()['/Contents'] = writer.add_object(StreamObject(stream_data=b'0.8 0.9 1 rg 0 0 612 792 re f'))
writer.mark_update(page_ref)
stream = BytesIO()
writer.write(stream)
signed = append_signature(stream.getvalue(), signer, 'TransparentSource', (100, 100, 388, 316), template='O2', image_bytes=data.getvalue(), display_name='Nguyễn Minh Ánh', signing_time=datetime(2026, 10, 2, 1, 30, tzinfo=timezone.utc))
(target / 'transparent-white-source.pdf').write_bytes(signed)
document = pdfium.PdfDocument(signed)
document.init_forms()
image = document[0].render(scale=2, draw_annots=True).to_pil()
image.crop((180, 920, 800, 1410)).save(target / 'transparent-white-source.png')
document.close()
