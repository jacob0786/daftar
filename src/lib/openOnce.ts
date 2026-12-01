// A second tap while a screen is still opening would stack it twice (Back would then be needed twice).
// Wrap anything that opens a screen: taps within a short moment of the last one are ignored.
let last = 0;

export function openOnce(open: () => void) {
  if (Date.now() - last < 700) return;
  last = Date.now();
  open();
}
