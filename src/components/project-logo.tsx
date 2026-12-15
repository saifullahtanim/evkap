import Image from "next/image";

export function ProjectLogo({
  className,
  priority = false,
}: {
  className: string;
  priority?: boolean;
}) {
  return (
    <Image
      alt="EVkap"
      className={className}
      height={400}
      priority={priority}
      sizes="240px"
      src="/logo.png"
      width={1272}
    />
  );
}
