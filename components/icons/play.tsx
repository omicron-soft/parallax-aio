import { Icon, type IconProps } from "./icon";

/** A play triangle: Google Play. Drawn for Parallax in the IconMCP style. */
export function PlayIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M4.25 2.9v10.2a.6.6 0 0 0 .9.52l8.6-5.1a.6.6 0 0 0 0-1.04l-8.6-5.1a.6.6 0 0 0-.9.52Z" />
        <path d="m4.4 2.6 6.1 7.3M4.4 13.4l6.1-7.3" />
      </g>
    </Icon>
  );
}
