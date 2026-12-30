import { Icon, type IconProps } from "./icon";

/** A five-point star, filled: a store rating. Drawn for Parallax in the IconMCP style. */
export function StarIcon(props: IconProps) {
  return (
    <Icon {...props}>
      <path
        fill="currentColor"
        d="m8 2.4 1.66 3.36 3.71.54-2.69 2.62.64 3.69L8 10.86l-3.32 1.75.64-3.69L2.63 6.3l3.71-.54L8 2.4Z"
      />
    </Icon>
  );
}
