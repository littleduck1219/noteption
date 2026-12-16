/** Keep distinct file names visible, but avoid repeating a title as its file name. */
export function documentLocation(title, relative) {
  const slash = relative.lastIndexOf('/');
  const basename = relative.slice(slash + 1);
  return basename === `${title}.md` ? relative.slice(0, Math.max(0, slash)) : relative;
}
