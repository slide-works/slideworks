import { useImageSrc } from '../../../slides/ImageSrcContext';
import type { QuestionBodyProps } from '../bodies';

// The pin slide's body with no live data: the picture, whole, as large as the body lets it be.
// TODO: the heat map of the pins is drawn over this picture.
export function PinBody({ slots }: QuestionBodyProps<'pin'>) {
  const imageSrc = useImageSrc();
  return (
    <img
      className="min-h-0 w-full flex-1 object-contain"
      src={imageSrc(slots.image.image)}
      alt={slots.image.alt}
    />
  );
}
