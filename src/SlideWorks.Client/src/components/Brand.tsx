import mark from './mark.svg';

// The logo and the name, as the top bar and the cards outside it show them. The parent lays them out.
export function Brand() {
  return (
    <>
      <img src={mark} alt="" className="size-6" />
      <span className="text-sm font-bold tracking-tight">SlideWorks</span>
    </>
  );
}
