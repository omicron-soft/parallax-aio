import { Icon, type IconProps } from "./icon";

/** A browser window: a website of the project. Drawn for Parallax in the IconMCP style. */
export function BrowserIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <g>
        <rect x="2.25" y="2.75" width="11.5" height="10.5" rx="2" />
        <line x1="2.25" y1="5.75" x2="13.75" y2="5.75" />
        <line x1="4.5" y1="4.25" x2="4.75" y2="4.25" />
        <line x1="6.5" y1="4.25" x2="6.75" y2="4.25" />
      </g>
    </Icon>
  );
}
