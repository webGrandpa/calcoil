/** Hand the report to the phone's share sheet (Mail, Gmail, Outlook…) or fall back to download + mailto. */
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

export function downloadFile(bytes: Uint8Array, name: string, type = XLSX) {
  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export type ShareOutcome = 'shared' | 'cancelled' | 'unsupported';

/**
 * Hands the report to the system share window, where the mail app takes the file as an attachment.
 * 'unsupported' when the browser has no such window or refuses the file: Chrome says yes in canShare()
 * and still turns a spreadsheet down when asked to share it, so the answer is only known by trying.
 */
export async function shareReport(bytes: Uint8Array, name: string, subject: string, body: string): Promise<ShareOutcome> {
  const file = new File([bytes as BlobPart], name, { type: XLSX });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (!nav.share || !nav.canShare?.({ files: [file] })) return 'unsupported';
  try {
    await nav.share({ files: [file], title: subject, text: body });
    return 'shared';
  } catch (e) {
    return e instanceof DOMException && e.name === 'AbortError' ? 'cancelled' : 'unsupported';
  }
}

/** A letter with the addressees, subject and text filled in. A web page cannot put a file into it. */
export function mailtoUrl(to: string, subject: string, body: string): string {
  const q = `subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  return `mailto:${encodeURIComponent(to.trim()).replace(/%40/g, '@').replace(/%2C/gi, ',')}?${q}`;
}

export function openLetter(to: string, subject: string, body: string) {
  window.location.href = mailtoUrl(to, subject, body);
}
