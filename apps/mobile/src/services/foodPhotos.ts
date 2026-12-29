import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX_SIDE = 1280;

const photoDirectory = () => new Directory(Paths.document, 'food-photos');
const photoFile = (name: string) => new File(photoDirectory(), name);

/** Saves a small JPEG copy (without location data) and removes the picker's temporary file. */
export async function storePhoto(uri: string): Promise<string> {
  try {
    // Decode at the small size: a full 50 MP photo needs about 200 MB of memory.
    const context = ImageManipulator.manipulate(uri, {
      maxWidth: MAX_SIDE,
      maxHeight: MAX_SIDE,
    });
    const image = await context.renderAsync();
    const saved = await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG });
    // Free the picture now instead of whenever JavaScript cleans up.
    image.release();
    context.release();
    photoDirectory().create({ intermediates: true, idempotent: true });
    const name = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}.jpg`;
    await new File(saved.uri).move(photoFile(name));
    return name;
  } finally {
    // Only ever delete the app's own cached copy, never a gallery original.
    if (uri.startsWith(Paths.cache.uri)) deleteQuietly(new File(uri));
  }
}

export function photoUri(name: string): string {
  return photoFile(name).uri;
}

export async function readPhotoBase64(name: string): Promise<string> {
  return photoFile(name).base64();
}

export function deletePhoto(name: string): void {
  deleteQuietly(photoFile(name));
}

/** Deletes every stored photo that no waiting item refers to. */
export function deletePhotosExcept(keep: Set<string>): void {
  const directory = photoDirectory();
  if (!directory.exists) return;
  for (const item of directory.list()) {
    if (item instanceof File && !keep.has(item.name)) deleteQuietly(item);
  }
}

function deleteQuietly(file: File): void {
  try {
    if (file.exists) file.delete();
  } catch {
    // A leftover file is retried by the clean-up when the app next starts.
  }
}
