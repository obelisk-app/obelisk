import IconSvg, { type IconProps } from './IconSvg';

export default function RotateIcon(props: IconProps) {
  return (
    <IconSvg {...props}>
      <path d="M20.5 10a8.5 8.5 0 1 0-.8 6M20.5 4.5V10H15" />
    </IconSvg>
  );
}
