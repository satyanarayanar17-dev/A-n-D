import { getFact } from '@/content/facts';
import { Fact } from '@/components/ui/fact';
import { MEASUREMENTS, SIZES, SIZE_CHART } from '@/content/pages/size-guide';

/**
 * The size chart: sizes down the side, measurements across the top. Every measurement stays an empty
 * cell until the `size.chart` fact is confirmed and the chart data exists, so the table can show its
 * structure without ever implying a measurement. One "to be confirmed" chip sits under the table.
 */
export function SizeTable({ caption }: { caption: string }) {
  const chart = SIZE_CHART;
  const confirmed = getFact('size.chart').status === 'confirmed' && chart !== null;
  return (
    <div className="ed-table-wrap" role="region" aria-label="Size chart" tabIndex={0} data-size-table={confirmed ? 'confirmed' : 'empty'}>
      <table className="ed-table">
        <caption className="ad-visually-hidden">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">Size</th>
            {MEASUREMENTS.map(measure => <th key={measure.key} scope="col">{measure.label}</th>)}
          </tr>
        </thead>
        <tbody>
          {SIZES.map(size => (
            <tr key={size} data-size={size}>
              <th scope="row">{size}</th>
              {MEASUREMENTS.map(measure => (
                <td key={measure.key}>
                  {confirmed && chart ? chart[size][measure.key] : <span className="ed-table-empty" role="img" aria-label="To be confirmed" />}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr><td colSpan={MEASUREMENTS.length + 1}><Fact id="size.chart" /> <span>{caption}</span></td></tr>
        </tfoot>
      </table>
    </div>
  );
}
