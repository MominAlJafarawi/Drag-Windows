// What kind of file is it: by extension on disk, by MIME type while it is still being dragged.
const fs = require('fs');
const { extOf } = require('./run');

const groups = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'avif', 'tif', 'tiff', 'gif', 'bmp'],
  video: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'm4v', 'wmv', '3gp', 'mts'],
  audio: ['mp3', 'm4a', 'wav', 'aac', 'flac', 'ogg', 'opus', 'wma', 'aiff', 'aif', 'amr'],
  pdf: ['pdf'],
  document: ['docx', 'doc', 'rtf', 'odt', 'txt', 'md', 'markdown', 'html', 'htm', 'srt'],
  presentation: ['pptx', 'ppt', 'odp'],
  spreadsheet: ['xlsx', 'xls', 'ods', 'csv'],
  ebook: ['epub'],
  archive: ['zip', '7z', 'rar', 'tar', 'gz', 'tgz', 'bz2', 'xz', 'tbz', 'txz'],
};
const byExt = Object.fromEntries(Object.entries(groups).flatMap(([k, list]) => list.map((e) => [e, k])));

const kindOfName = (name) => byExt[extOf(name)] || 'other';
function kindOf(file) {
  try { if (fs.statSync(file).isDirectory()) return 'folder'; } catch { /* use the name */ }
  return kindOfName(file);
}

const mimeExt = {
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/heic': 'heic', 'image/heif': 'heic', 'image/avif': 'avif',
  'application/pdf': 'pdf', 'application/zip': 'zip', 'application/x-zip-compressed': 'zip', 'application/x-7z-compressed': '7z',
  'application/epub+zip': 'epub', 'text/plain': 'txt', 'text/markdown': 'md', 'text/html': 'html', 'text/csv': 'csv', 'application/msword': 'doc',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'application/vnd.ms-powerpoint': 'ppt',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.ms-excel': 'xls',
};
// A stand-in file name for a dragged item whose real name is not known yet.
function standIn(mime) {
  if (mimeExt[mime]) return 'x.' + mimeExt[mime];
  if (mime.startsWith('image/')) return 'x.tiff';
  if (mime.startsWith('video/')) return 'x.mp4';
  if (mime.startsWith('audio/')) return 'x.mp3';
  return 'x.unknown';
}

module.exports = { kindOf, kindOfName, standIn };
