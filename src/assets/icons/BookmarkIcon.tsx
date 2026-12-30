import IconSvg, { type IconProps } from './IconSvg';

export default function BookmarkIcon(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M7 3h10a2 2 0 0 1 2 2v16l-7-5-7 5V5a2 2 0 0 1 2-2Z" />
    </IconSvg>
  );
}
