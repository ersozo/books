export function Avatar({ name }: { name: string }) {
  return (
    <span className="avatar" aria-hidden="true">
      {[...name][0]?.toLocaleUpperCase("tr")}
    </span>
  );
}
