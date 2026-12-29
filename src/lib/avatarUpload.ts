
export async function prepareAvatar(file: File): Promise<File> {
  if (!['image/jpeg','image/png','image/webp'].includes(file.type)) {
    throw new Error('Unsupported photo format.');
  }

  if (file.size <= 0 || file.size > 5 * 1024 * 1024) {
    throw new Error('Invalid photo size.');
  }

  const url = URL.createObjectURL(file);

  try {
    const image = new Image();
    image.src = url;
    await image.decode();

    const width = image.naturalWidth;
    const height = image.naturalHeight;

    if (!width || !height) {
      throw new Error('Invalid photo dimensions.');
    }

    const scale = Math.min(1, 1024 / Math.max(width, height));

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));

    const context = canvas.getContext('2d');

    if (!context) {
      throw new Error('Photo processing unavailable.');
    }

    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);

    context.drawImage(
      image,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        result => result
          ? resolve(result)
          : reject(new Error('Photo conversion failed.')),
        'image/jpeg',
        0.88
      );
    });

    if (blob.type !== 'image/jpeg' ||
        blob.size <= 0 ||
        blob.size > 5 * 1024 * 1024) {
      throw new Error('Invalid converted photo.');
    }

    return new File([blob], 'profile.jpg', {
      type: 'image/jpeg'
    });

  } finally {
    URL.revokeObjectURL(url);
  }
}
