import mark from './mark.svg';

// The logo and the name, as the top bar and the cards outside it show them. The parent lays them out.
export function Brand() {
  return (
    <>
      <img src={mark} alt="" className="size-6" />
      {/* In a top bar with no room for the whole name (large text on a phone), the mark stands alone.
          The width is in rem, so it follows the text size. */}
      <span className="text-sm font-bold tracking-tight @max-[12rem]/bar:sr-only">SlideWorks</span>
    </>
  );
}
