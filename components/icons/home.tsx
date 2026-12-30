import { Icon, type IconProps } from "./icon";

/** A house: a project's overview. Drawn for Parallax in the IconMCP style. */
export function HomeIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <path d="M2.75 7.25 8 2.75l5.25 4.5" />
        <path d="M4.25 6.25v6.25a.75.75 0 0 0 .75.75h6a.75.75 0 0 0 .75-.75V6.25" />
        <path d="M6.75 13.25V9.75h2.5v3.5" />
      </g>
    </Icon>
  );
}
