/**
 * سطر «لا يوجد» للوثائق المطبوعة: خانة واحدة تمتد على كل الأعمدة، يقطعها خط مائل
 * من الزاوية إلى الزاوية، وفي وسطها العبارة. يُستعمل حين تكون القائمة فارغة.
 */
export function PrintNoneRow({ colSpan, text, height = "14cm" }: { colSpan: number; text: string; height?: string }) {
  return (
    <tr>
      <td colSpan={colSpan} className="relative p-0" style={{ height }}>
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <line x1="100" y1="0" x2="0" y2="100" stroke="black" strokeWidth="1" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="relative flex h-full items-center justify-center">
          <span className="bg-white px-4 py-1 text-[14pt] font-bold">{text}</span>
        </span>
      </td>
    </tr>
  );
}
