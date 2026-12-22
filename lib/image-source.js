'use strict';

/** Decides what a linked image should show in the lightbox. Pure URL logic, tested in test/. */
globalThis.imageSource = (() => {
  const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i;
  const UUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/;

  function parse(url) {
    try { return new URL(url); } catch { return null; }
  }

  /** The id in an upload's address, whichever of GitHub's two forms it has. */
  function uploadId(url) {
    const isUpload = url.hostname === 'private-user-images.githubusercontent.com'
      || (url.hostname === 'github.com' && url.pathname.startsWith('/user-attachments/assets/'));
    return isUpload ? UUID.exec(url.pathname)?.[0] : undefined;
  }

  /** { repo, path } of a file in a repository: its page, its raw redirect or its raw file. */
  function repoFile(url) {
    const match = url.hostname === 'github.com' ? /^(\/[^/]+\/[^/]+)\/(?:blob|raw)(\/.+)$/.exec(url.pathname)
      : url.hostname === 'raw.githubusercontent.com' ? /^(\/[^/]+\/[^/]+)(\/.+)$/.exec(url.pathname)
      : null;
    return match && { repo: match[1], path: match[2] };
  }

  /** Equal for two addresses of the same resource. */
  function identity(url) {
    const id = uploadId(url);
    if (id) return `upload:${id}`;
    const file = repoFile(url);
    if (file) return `file:${file.repo}${file.path}`;
    // Elsewhere the query can be what picks the image.
    return url.origin + url.pathname + url.search;
  }

  /** Address of the image itself when the link goes to an image file on GitHub, else null. */
  function linkedImage(url) {
    if (!IMAGE_FILE.test(url.pathname)) return null;
    if (/^(private-user-images|user-images)\.githubusercontent\.com$/.test(url.hostname)) return url.href;
    const file = repoFile(url);
    return file && `https://github.com${file.repo}/raw${file.path}`;
  }

  /**
   * @param href    where the link goes
   * @param shown   address of the image as displayed
   * @param aliases other addresses of the same image (src attribute, address before GitHub's proxy)
   * @returns the address to show, or null when the link leads to something else
   */
  function resolve(href, shown, aliases = []) {
    const target = parse(href);
    if (!target) return null;
    const same = [shown, ...aliases].map(parse).some((url) => url && identity(url) === identity(target));
    // A thumbnail can link to its full-size file; show the file. Other sites' files are blocked by
    // GitHub's content security policy, so those links are left alone.
    return same ? shown : linkedImage(target);
  }

  /** Signed upload addresses expire after minutes; this one redirects to a freshly signed one. */
  function freshUrl(src) {
    const url = parse(src);
    const id = url?.hostname === 'private-user-images.githubusercontent.com' && uploadId(url);
    return id ? `https://github.com/user-attachments/assets/${id}` : null;
  }

  return { resolve, freshUrl };
})();
