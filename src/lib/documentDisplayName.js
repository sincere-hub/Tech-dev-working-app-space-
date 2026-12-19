
export function filenameStem(name) {
  return String(name || '').replace(/\.[a-z0-9]{1,20}$/i,'');
}

export function documentDisplayName(record) {
  const original = String(
    record?.metadata?.file_name || ''
  );

  const extension =
    original.match(/\.([a-z0-9]{1,20})$/i)?.[0] || '';

  if (!String(record?.title || '').trim()) {
    return original || 'Document';
  }

  let stem = String(record.title).trim();

  if (
    extension &&
    stem.toLowerCase().endsWith(extension.toLowerCase())
  ) {
    stem = stem.slice(0,-extension.length);
  } else if (extension) {
    stem = stem.replace(
      /\.(pdf|docx?|xlsx?|pptx?|odt|ods|odp|png|jpe?g|webp|gif|avif|txt|csv|md|json|zip|log)$/i,
      ''
    );
  }

  stem = stem
    .replace(/[<>:"/\\|?*\x00-\x1f\x7f]/g,'_')
    .trim()
    .replace(/[. ]+$/g,'');

  if (!stem) stem = 'Document';

  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(stem)) {
    stem = '_' + stem;
  }

  stem = Array.from(stem)
    .slice(0,180)
    .join('')
    .replace(/[. ]+$/g,'');

  return stem + extension;
}
