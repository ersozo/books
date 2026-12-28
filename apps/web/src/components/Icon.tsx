const PATHS = {
  plus: "M12 5v14M5 12h14",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14ZM20 20l-4-4",
  back: "M19 12H5M11 6l-6 6 6 6",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  barcode: "M4 6v12M8 6v12M11 6v12M15 6v12M17.5 6v12M20 6v12",
  bars: "M5 20v-8M12 20V4M19 20v-5",
  close: "M6 6l12 12M18 6 6 18",
};

/** A decorative line icon; the control around it carries the label. */
export function Icon({ name }: { name: keyof typeof PATHS }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}

/** The app mark: books on a shelf, matching icon.svg. */
export function Logo() {
  return (
    <svg className="logo" viewBox="100 100 312 300" aria-hidden="true">
      <path d="M132 128h64v232h-64zM336 176h44v184h-44zM112 372h288v16H112z" fill="currentColor" />
      <path d="M208 160h48v200h-48z" fill="currentColor" opacity=".5" />
      <path d="M268 112h56v248h-56z" fill="#e5532d" />
    </svg>
  );
}
