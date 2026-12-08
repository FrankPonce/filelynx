/** One line glyph per category (documents, images, a wire cube for 3D…), shared with the public site's pillars. */
export function CategoryGlyph({ id }: { id: string }) {
  return (
    <svg className="catglyph" viewBox="0 0 48 48" aria-hidden fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="square" strokeLinejoin="miter">
      {shape(id)}
    </svg>
  );
}

function shape(id: string) {
  switch (id) {
    case 'documents':
      return (
        <>
        <path d="M10 4h19l9 9v31H10Z" />
        <path d="M29 4v9h9" />
        <path d="M16 22h16M16 28h16M16 34h10" />
      </>
      );
    case 'images':
      return (
        <>
        <path d="M5 8h38v32H5Z" />
        <circle cx="16" cy="18" r="3.5" />
        <path d="M5 36l11-11 8 8 6-6 13 13" />
      </>
      );
    case 'video-audio':
      return (
        <>
        <path d="M4 9h40v30H4Z" />
        <path d="M4 15h40M4 33h40M10 9v6M16 9v6M22 9v6M28 9v6M34 9v6M40 9v6M10 33v6M16 33v6M22 33v6M28 33v6M34 33v6M40 33v6" strokeWidth="1.75" />
        <path d="M20 19.5v9l7.5-4.5Z" fill="currentColor" />
      </>
      );
    case '3d':
      return (
        <>
        
        <path d="M8 16h22v22H8Z" />
        <path d="M8 16l10-10h22v22l-10 10M30 16l10-10" />
        <path d="M18 6v22h22M18 28l-10 10" strokeDasharray="3 3" strokeWidth="1.75" />
      </>
      );
    case 'text':
      return (
        <>
        <path d="M8 8h22M19 8v32M14 40h10" />
        <path d="M32 22h10M32 30h10M32 38h8" strokeWidth="2" />
      </>
      );
    case 'data':
      return (
        <>
        <path d="M16 12 5 24l11 12M32 12l11 12-11 12" />
        <path d="M27 8 21 40" />
      </>
      );
    case 'files':
      return (
        <>
        <path d="M4 10h14l4 5h22v25H4Z" />
        <path d="M4 19h40" />
      </>
      );
    case 'create':
      return (
        <>
        
        <path d="M24 4 37 20 30 40H18L11 20Z" />
        <path d="M24 4v19" />
        <circle cx="24" cy="26" r="3" />
        <path d="M16 44h16" />
      </>
      );
    case 'privacy':
      return (
        <>
        <path d="M24 4 40 10v12c0 10.5-6.5 18.5-16 22C14.5 40.5 8 32.5 8 22V10Z" />
        <path d="M17 24l5 5 9-10" />
      </>
      );
    case 'transfer':
      return (
        <>
        <path d="M6 16h33M31 8l8 8-8 8" />
        <path d="M42 32H9M17 24l-8 8 8 8" />
      </>
      );
    default:
      return <path d="M10 4h19l9 9v31H10Z" />;
  }
}
