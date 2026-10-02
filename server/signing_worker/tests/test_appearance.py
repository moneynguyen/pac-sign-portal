import io
import unittest
from datetime import datetime, timezone

from PIL import Image, ImageChops

from pac_signing_worker.appearance import AppearanceError, render_signature_appearance


def signature_png(width: int = 240, height: int = 80) -> bytes:
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    pixels = image.load()
    for x in range(8, width - 8):
        y = height // 2 + ((x // 12) % 5) - 2
        pixels[x, y] = (15, 90, 70, 255)
        if y + 1 < height:
            pixels[x, y + 1] = (15, 90, 70, 255)
    output = io.BytesIO()
    image.save(output, format="PNG")
    return output.getvalue()


class SignatureAppearanceTests(unittest.TestCase):
    def test_white_source_background_is_removed_but_blue_and_black_ink_survive(self):
        source = Image.new('RGB', (400, 300), (255, 255, 255))
        for x in range(100, 300):
            for y in range(130, 170):
                source.putpixel((x, y), (20, 80, 150) if x < 200 else (0, 0, 0))
        data = io.BytesIO()
        source.save(data, format='PNG')
        result = render_signature_appearance(data.getvalue(), 'O3', None, datetime.now(timezone.utc), 144, 108)
        self.assertEqual(result.getpixel((100, 100))[3], 0, 'White inside the source image must not cover PDF contents')
        self.assertEqual(result.getpixel((200, 216)), (20, 80, 150, 255))
        self.assertEqual(result.getpixel((350, 216)), (0, 0, 0, 255))

    def test_transparent_background_and_text_below_image(self):
        # A solid red marker identifies the image independently of text pixels.
        marker = Image.new('RGBA', (240, 80), (255, 0, 0, 255))
        data = io.BytesIO()
        marker.save(data, format='PNG')
        for template in ('O1', 'O2', 'O3'):
            image = render_signature_appearance(data.getvalue(), template, 'Nguyễn Minh Ánh', datetime.now(timezone.utc), 144, 108)
            self.assertEqual(image.getpixel((0, 0))[3], 0)
            red_rows = [y for y in range(image.height) for x in range(image.width) if image.getpixel((x, y)) == (255, 0, 0, 255)]
            text_rows = [y for y in range(image.height) for x in range(image.width) if image.getpixel((x, y))[3] > 0 and image.getpixel((x, y))[1] > image.getpixel((x, y))[0]]
            self.assertTrue(red_rows)
            if template != 'O3':
                self.assertTrue(text_rows)
                self.assertGreater(min(text_rows), max(red_rows))
            else:
                self.assertFalse(text_rows)

    def test_o1_o2_and_o3_render_distinct_proportional_compositions(self):
        signature = signature_png()
        signed_at = datetime(2026, 10, 1, 8, 15, 30, tzinfo=timezone.utc)
        o1 = render_signature_appearance(signature, "O1", None, signed_at, 200, 150)
        o2 = render_signature_appearance(signature, "O2", "Nguyễn Minh Ánh", signed_at, 200, 150)
        o3 = render_signature_appearance(signature, "O3", None, signed_at, 200, 150)

        self.assertEqual(o1.size, (800, 600))
        self.assertEqual(o2.size, (800, 600))
        self.assertEqual(o3.size, (800, 600))
        self.assertIsNotNone(ImageChops.difference(o1.convert("RGB"), o2.convert("RGB")).getbbox())
        self.assertIsNotNone(ImageChops.difference(o2.convert("RGB"), o3.convert("RGB")).getbbox())

    def test_small_o3_is_supported_without_forced_minimum_size(self):
        image = render_signature_appearance(signature_png(), "O3", None, datetime.now(timezone.utc), 18, 13.5)

        self.assertEqual(image.size, (72, 54))
        self.assertIsNotNone(image.getchannel("A").getbbox())

    def test_o2_requires_display_name_and_bad_images_are_rejected(self):
        with self.assertRaises(AppearanceError):
            render_signature_appearance(signature_png(), "O2", "  ", datetime.now(timezone.utc), 200, 150)
        with self.assertRaises(AppearanceError):
            render_signature_appearance(b"not-an-image", "O1", None, datetime.now(timezone.utc), 200, 150)


if __name__ == "__main__":
    unittest.main()
