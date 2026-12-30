import { Icon, type IconProps } from "./icon";

/** Three sliders: project settings. Drawn for Parallax in the IconMCP style. */
export function SlidersIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <line x1="2.75" y1="4.5" x2="13.25" y2="4.5" />
        <line x1="2.75" y1="8" x2="13.25" y2="8" />
        <line x1="2.75" y1="11.5" x2="13.25" y2="11.5" />
        <circle cx="10.25" cy="4.5" r="1.5" />
        <circle cx="5.5" cy="8" r="1.5" />
        <circle cx="9" cy="11.5" r="1.5" />
      </g>
    </Icon>
  );
}
