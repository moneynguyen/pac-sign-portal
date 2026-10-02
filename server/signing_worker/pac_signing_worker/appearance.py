import math
import os
from datetime import datetime
from io import BytesIO
from pathlib import Path
from zoneinfo import ZoneInfo

from PIL import Image, ImageDraw, ImageFont, UnidentifiedImageError


class AppearanceError(ValueError):
    """Raised when a signature appearance cannot be rendered safely."""


TIME_ZONE = ZoneInfo("Asia/Ho_Chi_Minh")
MAX_RENDER_PIXELS = 12_000_000
UPSCALE_PER_POINT = 4


def _font_path(*, bold: bool) -> str:
    configured = os.environ.get("SIGNATURE_FONT_BOLD_PATH" if bold else "SIGNATURE_FONT_PATH")
    candidates = [configured] if configured else []
    if os.name == "nt":
        candidates.extend(
            [
                r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf",
                r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
            ]
        )
    else:
        candidates.extend(
            [
                "/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf",
                "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
            ]
        )
    for candidate in candidates:
        if candidate and Path(candidate).is_file():
            return candidate
    raise AppearanceError("A Vietnamese-capable font is not installed.")


def _load_signature_image(image_bytes: bytes) -> Image.Image:
    if not isinstance(image_bytes, bytes) or not image_bytes or len(image_bytes) > 2 * 1024 * 1024:
        raise AppearanceError("Signature image is empty or exceeds its size limit.")
    try:
        with Image.open(BytesIO(image_bytes)) as source:
            if source.format not in {"PNG", "JPEG"} or source.width > 6000 or source.height > 6000:
                raise AppearanceError("Signature image format or dimensions are not supported.")
            if source.width * source.height > 12_000_000:
                raise AppearanceError("Signature image has too many pixels.")
            source.load()
            image = source.convert("RGBA")
            # Match the browser preview: remove only neutral white/near-white.
            # Perform this before resizing to avoid opaque image-edge seams.
            cleaned = bytearray(image.tobytes())
            for offset in range(0, len(cleaned), 4):
                red, green, blue, alpha = cleaned[offset:offset + 4]
                low, high = min(red, green, blue), max(red, green, blue)
                if low >= 240 and high - low <= 12:
                    alpha = int(alpha * max(0, (245 - low) / 5) + 0.5)
                cleaned[offset + 3] = alpha
            return Image.frombytes('RGBA', image.size, bytes(cleaned))
    except (UnidentifiedImageError, OSError, ValueError) as exc:
        if isinstance(exc, AppearanceError):
            raise
        raise AppearanceError("Signature image is invalid.") from exc


def _wrap_text(draw: ImageDraw.ImageDraw, value: str, font: ImageFont.FreeTypeFont, width: int) -> list[str]:
    lines: list[str] = []
    current = ""
    for word in value.split():
        candidate = f"{current} {word}".strip()
        if current and draw.textlength(candidate, font=font) > width:
            lines.append(current)
            current = word
        else:
            current = candidate
    if current:
        lines.append(current)
    return lines or [""]


def _fit_font(
    draw: ImageDraw.ImageDraw,
    value: str,
    font_path: str,
    max_width: int,
    max_height: int,
    start_size: int,
) -> tuple[ImageFont.FreeTypeFont, list[str], int]:
    for size in range(max(5, start_size), 4, -1):
        font = ImageFont.truetype(font_path, size=size)
        lines = _wrap_text(draw, value, font, max_width)
        line_height = max(1, font.getbbox("Ag")[3] - font.getbbox("Ag")[1])
        spacing = max(1, round(size * 0.12))
        total_height = len(lines) * line_height + max(0, len(lines) - 1) * spacing
        if total_height <= max_height and all(draw.textlength(line, font=font) <= max_width for line in lines):
            return font, lines, spacing
    raise AppearanceError("Signature text does not fit this appearance size.")


def render_signature_appearance(
    image_bytes: bytes,
    template: str,
    display_name: str | None,
    signed_at: datetime,
    width_points: float,
    height_points: float,
) -> Image.Image:
    if template not in {"O1", "O2", "O3"}:
        raise AppearanceError("Signature template is not supported.")
    if not math.isfinite(width_points) or not math.isfinite(height_points) or width_points <= 0 or height_points <= 0:
        raise AppearanceError("Signature appearance dimensions are invalid.")
    if template == "O2" and (not isinstance(display_name, str) or not display_name.strip()):
        raise AppearanceError("O2 requires a signer display name.")

    image = _load_signature_image(image_bytes)
    # Fixed design coordinates keep both image and text proportional at tiny sizes.
    canvas_width, canvas_height = 576, 432
    canvas = Image.new("RGBA", (canvas_width, canvas_height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)
    margin = 19.44
    image_bottom = 412.56 if template == "O3" else 336 if template == "O1" else 280
    available_width, available_height = canvas_width - 2 * margin, image_bottom - margin
    ratio = min(available_width / image.width, available_height / image.height)
    image = image.resize((max(1, round(image.width * ratio)), max(1, round(image.height * ratio))), Image.Resampling.LANCZOS)
    image_x = round((canvas_width - image.width) / 2)
    image_y = round(margin + (available_height - image.height) / 2)
    canvas.alpha_composite(image, (image_x, image_y))

    def centered_text(value, top, font_path, size):
        font, lines, spacing = _fit_font(draw, value, font_path, 537, 50, size)
        y = top
        for line in lines:
            bbox = draw.textbbox((0, 0), line, font=font)
            x = (canvas_width - draw.textlength(line, font=font)) / 2
            draw.text((x, y - bbox[1]), line, font=font, fill=(23, 103, 79, 255))
            y += bbox[3] - bbox[1] + spacing

    if template == "O2":
        centered_text(display_name.strip(), 304, _font_path(bold=True), 36)
    if template != "O3":
        signed_local = signed_at.replace(tzinfo=TIME_ZONE) if signed_at.tzinfo is None else signed_at.astimezone(TIME_ZONE)
        centered_text(signed_local.strftime("Ký lúc: %d/%m/%Y %H:%M:%S"), 376, _font_path(bold=False), 28)
    render_scale = min(UPSCALE_PER_POINT, math.sqrt(MAX_RENDER_PIXELS / (width_points * height_points)))
    return canvas.resize((max(1, round(width_points * render_scale)), max(1, round(height_points * render_scale))), Image.Resampling.LANCZOS)
