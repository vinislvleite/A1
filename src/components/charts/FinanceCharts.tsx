import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import Svg, { Circle, G, Line, Path, Polyline, Rect, Text as SvgText } from 'react-native-svg';

export interface ChartSlice {
  label: string;
  value: number;
  color: string;
  percentage?: number;
}

export interface ChartPoint {
  label: string;
  value: number;
  secondaryValue?: number;
}

export interface GroupedBarItem {
  label: string;
  currentValue: number;
  baselineValue: number;
}

export interface WaterfallChartStep {
  label: string;
  startValue: number;
  endValue: number;
  amount: number;
  color: string;
}

export interface ScatterPlotPoint {
  label: string;
  x: number;
  y: number;
}

function formatCompactMoney(val: number, hidden?: boolean): string {
  if (hidden) return '•••';
  const abs = Math.abs(val);
  const sign = val < 0 ? '-' : '';
  if (abs >= 1000000) return `${sign}${(abs / 1000000).toFixed(1)}M`;
  if (abs >= 1000) return `${sign}${(abs / 1000).toFixed(1)}k`;
  return `${sign}${abs.toFixed(0)}`;
}

const AXIS_LABEL_ABBR: Record<string, string> = {
  'Alimentação': 'Alim.',
  'Transporte': 'Transp.',
  'Educação': 'Educ.',
  'Serviços': 'Serv.',
  'Saldo Inicial': 'Saldo I.',
  'Saldo Final': 'Saldo F.',
  'Receitas': 'Receit.',
  'Demais Desp.': 'Demais',
};

function formatAxisLabel(label: string, maxLen: number): string {
  const trimmed = label.trim();
  if (AXIS_LABEL_ABBR[trimmed]) {
    return AXIS_LABEL_ABBR[trimmed];
  }
  if (trimmed.length <= maxLen) {
    return trimmed;
  }
  return `${trimmed.slice(0, Math.max(1, maxLen - 1)).trimEnd()}.`;
}

function polarToCartesian(cx: number, cy: number, radius: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180.0;
  return {
    x: cx + radius * Math.cos(rad),
    y: cy + radius * Math.sin(rad),
  };
}

function buildArcPath(
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  startAngle: number,
  endAngle: number
): string {
  const sweep = Math.min(359.9, Math.max(0.1, endAngle - startAngle));
  const adjEnd = startAngle + sweep;
  const startOuter = polarToCartesian(cx, cy, outerR, adjEnd);
  const endOuter = polarToCartesian(cx, cy, outerR, startAngle);
  const startInner = polarToCartesian(cx, cy, innerR, adjEnd);
  const endInner = polarToCartesian(cx, cy, innerR, startAngle);
  const largeArcFlag = sweep <= 180 ? '0' : '1';

  return [
    `M ${startOuter.x.toFixed(2)} ${startOuter.y.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 ${largeArcFlag} 0 ${endOuter.x.toFixed(2)} ${endOuter.y.toFixed(2)}`,
    `L ${endInner.x.toFixed(2)} ${endInner.y.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 ${largeArcFlag} 1 ${startInner.x.toFixed(2)} ${startInner.y.toFixed(2)}`,
    'Z',
  ].join(' ');
}

export function SvgPieChart({
  data,
  size = 180,
  hideValues = false,
  centerLabel = 'Total',
  centerValueText,
}: {
  data: ChartSlice[];
  size?: number;
  hideValues?: boolean;
  centerLabel?: string;
  centerValueText?: string;
}) {
  const positive = data.filter((d) => d.value > 0);
  const total = positive.reduce((s, d) => s + d.value, 0);

  if (positive.length === 0 || total <= 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sem dados suficientes para exibir o gráfico.</Text>
      </View>
    );
  }

  const cx = size / 2;
  const cy = size / 2;
  const outerR = size * 0.44;
  const innerR = size * 0.27;
  let angleCursor = 0;

  return (
    <View style={styles.pieWrapper}>
      <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <G>
          {positive.length === 1 ? (
            <Circle
              cx={cx}
              cy={cy}
              r={(outerR + innerR) / 2}
              stroke={positive[0].color}
              strokeWidth={outerR - innerR}
              fill="none"
            />
          ) : (
            positive.map((slice, idx) => {
              const angle = (slice.value / total) * 360;
              const startA = angleCursor;
              const endA = angleCursor + angle;
              angleCursor = endA;
              return (
                <Path
                  key={`${slice.label}-${idx}`}
                  d={buildArcPath(cx, cy, outerR, innerR, startA, endA)}
                  fill={slice.color}
                />
              );
            })
          )}
          <SvgText
            x={cx}
            y={cy - 6}
            fill="#94A3B8"
            fontSize="11"
            textAnchor="middle">
            {centerLabel}
          </SvgText>
          <SvgText
            x={cx}
            y={cy + 12}
            fill="#F8FAFC"
            fontSize="13"
            fontWeight="700"
            textAnchor="middle">
            {hideValues ? '••••' : centerValueText ?? formatCompactMoney(total)}
          </SvgText>
        </G>
      </Svg>

      <View style={styles.legendList}>
        {positive.slice(0, 6).map((item, idx) => (
          <View key={`${item.label}-leg-${idx}`} style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: item.color }]} />
            <Text style={styles.legendName} numberOfLines={1}>
              {item.label}
            </Text>
            <Text style={styles.legendPct}>
              {item.percentage !== undefined
                ? `${item.percentage.toFixed(1)}%`
                : `${((item.value / total) * 100).toFixed(1)}%`}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

export function SvgBarChart({
  data,
  height = 190,
  barColor = '#3B82F6',
  highlightMax = false,
  hideValues = false,
}: {
  data: { label: string; value: number; color?: string }[];
  height?: number;
  barColor?: string;
  highlightMax?: boolean;
  hideValues?: boolean;
}) {
  if (data.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sem registros para exibir barras.</Text>
      </View>
    );
  }

  const width = 320;
  const padTop = 22;
  const padBottom = 30;
  const padX = 14;
  const plotH = height - padTop - padBottom;
  const maxVal = Math.max(1, ...data.map((d) => d.value));
  const step = (width - padX * 2) / data.length;
  const barW = Math.min(28, Math.max(10, step * 0.62));

  return (
    <View style={styles.svgContainer}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line
          x1={padX}
          y1={padTop + plotH}
          x2={width - padX}
          y2={padTop + plotH}
          stroke="#334155"
          strokeWidth={1}
        />
        {data.map((item, idx) => {
          const barH = Math.max(3, (item.value / maxVal) * plotH);
          const x = padX + idx * step + (step - barW) / 2;
          const y = padTop + plotH - barH;
          const isPeak = highlightMax && item.value === maxVal && maxVal > 0;
          const fill = item.color ?? (isPeak ? '#F59E0B' : barColor);

          return (
            <G key={`${item.label}-${idx}`}>
              <Rect x={x} y={y} width={barW} height={barH} rx={4} fill={fill} />
              <SvgText
                x={x + barW / 2}
                y={y - 5}
                fill="#CBD5E1"
                fontSize="9"
                textAnchor="middle">
                {formatCompactMoney(item.value, hideValues)}
              </SvgText>
              <SvgText
                x={x + barW / 2}
                y={height - 10}
                fill="#94A3B8"
                fontSize="9"
                textAnchor="middle">
                {formatAxisLabel(item.label, 7)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export function SvgGroupedBarChart({
  data,
  height = 200,
  currentLabel = 'Atual',
  baselineLabel = 'Comparado',
  hideValues = false,
}: {
  data: GroupedBarItem[];
  height?: number;
  currentLabel?: string;
  baselineLabel?: string;
  hideValues?: boolean;
}) {
  if (data.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sem categorias para comparar entre períodos.</Text>
      </View>
    );
  }

  const sliced = data.slice(0, 6);
  const width = 320;
  const padTop = 20;
  const padBottom = 34;
  const padX = 12;
  const plotH = height - padTop - padBottom;
  const maxVal = Math.max(
    1,
    ...sliced.flatMap((d) => [d.currentValue, d.baselineValue])
  );
  const groupW = (width - padX * 2) / sliced.length;
  const barW = Math.min(16, Math.max(8, groupW * 0.34));

  return (
    <View>
      <View style={styles.inlineLegend}>
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, { backgroundColor: '#2563EB' }]} />
          <Text style={styles.inlineLegendText}>{currentLabel}</Text>
        </View>
        <View style={styles.legendRow}>
          <View style={[styles.legendDot, { backgroundColor: '#64748B' }]} />
          <Text style={styles.inlineLegendText}>{baselineLabel}</Text>
        </View>
      </View>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line
          x1={padX}
          y1={padTop + plotH}
          x2={width - padX}
          y2={padTop + plotH}
          stroke="#334155"
          strokeWidth={1}
        />
        {sliced.map((item, idx) => {
          const curH = Math.max(2, (item.currentValue / maxVal) * plotH);
          const baseH = Math.max(2, (item.baselineValue / maxVal) * plotH);
          const groupStart = padX + idx * groupW;
          const xBase = groupStart + groupW / 2 - barW - 2;
          const xCur = groupStart + groupW / 2 + 2;

          return (
            <G key={`${item.label}-${idx}`}>
              <Rect
                x={xBase}
                y={padTop + plotH - baseH}
                width={barW}
                height={baseH}
                rx={3}
                fill="#64748B"
              />
              <Rect
                x={xCur}
                y={padTop + plotH - curH}
                width={barW}
                height={curH}
                rx={3}
                fill="#2563EB"
              />
              <SvgText
                x={xCur + barW / 2}
                y={padTop + plotH - curH - 4}
                fill="#93C5FD"
                fontSize="8"
                textAnchor="middle">
                {formatCompactMoney(item.currentValue, hideValues)}
              </SvgText>
              <SvgText
                x={groupStart + groupW / 2}
                y={height - 12}
                fill="#94A3B8"
                fontSize="8"
                textAnchor="middle">
                {formatAxisLabel(item.label, 8)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export function SvgLineChart({
  data,
  height = 190,
  lineColor = '#60A5FA',
  secondaryColor = '#64748B',
  hideValues = false,
}: {
  data: ChartPoint[];
  height?: number;
  lineColor?: string;
  secondaryColor?: string;
  hideValues?: boolean;
}) {
  if (data.length < 2) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>São necessários ao menos 2 pontos para a curva.</Text>
      </View>
    );
  }

  const width = 320;
  const padTop = 22;
  const padBottom = 30;
  const padLeft = 40;
  const padRight = 14;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const allVals = data.flatMap((d) =>
    d.secondaryValue !== undefined ? [d.value, d.secondaryValue] : [d.value]
  );
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(1, maxVal - minVal);

  const toY = (v: number) => padTop + ((maxVal - v) / span) * plotH;
  const toX = (i: number) => padLeft + (i / (data.length - 1)) * plotW;

  const primaryPoints = data.map((d, i) => `${toX(i).toFixed(1)},${toY(d.value).toFixed(1)}`).join(' ');
  const hasSecondary = data.some((d) => d.secondaryValue !== undefined);
  const secondaryPoints = hasSecondary
    ? data
        .map((d, i) => `${toX(i).toFixed(1)},${toY(d.secondaryValue ?? d.value).toFixed(1)}`)
        .join(' ')
    : '';

  const zeroInRange = minVal < 0 && maxVal > 0;
  const labelInterval = data.length <= 6 ? 1 : Math.max(1, Math.ceil(data.length / 6));

  return (
    <View style={styles.svgContainer}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line x1={padLeft} y1={padTop} x2={width - padRight} y2={padTop} stroke="#1E293B" strokeWidth={1} />
        <Line
          x1={padLeft}
          y1={padTop + plotH}
          x2={width - padRight}
          y2={padTop + plotH}
          stroke="#334155"
          strokeWidth={1}
        />
        {zeroInRange && (
          <Line
            x1={padLeft}
            y1={toY(0)}
            x2={width - padRight}
            y2={toY(0)}
            stroke="#EF4444"
            strokeDasharray="4,4"
            strokeWidth={1}
          />
        )}

        <SvgText x={4} y={padTop + 4} fill="#94A3B8" fontSize="9">
          {formatCompactMoney(maxVal, hideValues)}
        </SvgText>
        <SvgText x={4} y={padTop + plotH} fill="#94A3B8" fontSize="9">
          {formatCompactMoney(minVal, hideValues)}
        </SvgText>

        {hasSecondary && (
          <Polyline
            fill="none"
            stroke={secondaryColor}
            strokeWidth={2}
            strokeDasharray="4,3"
            points={secondaryPoints}
          />
        )}

        <Polyline fill="none" stroke={lineColor} strokeWidth={2.5} points={primaryPoints} />

        {data.map((d, i) => {
          const x = toX(i);
          const y = toY(d.value);
          const showLabel = i === 0 || i === data.length - 1 || i % labelInterval === 0;
          return (
            <G key={`${d.label}-${i}`}>
              {(data.length <= 14 || showLabel) && (
                <Circle cx={x} cy={y} r={3} fill={lineColor} />
              )}
              {showLabel && (
                <SvgText
                  x={x}
                  y={height - 8}
                  fill="#94A3B8"
                  fontSize="8.5"
                  textAnchor="middle">
                  {d.label}
                </SvgText>
              )}
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export function SvgWaterfallChart({
  steps,
  height = 200,
  hideValues = false,
}: {
  steps: WaterfallChartStep[];
  height?: number;
  hideValues?: boolean;
}) {
  if (steps.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sem dados para fluxo de caixa em cascata.</Text>
      </View>
    );
  }

  const width = 320;
  const padTop = 24;
  const padBottom = 34;
  const padX = 12;
  const plotH = height - padTop - padBottom;

  const allVals = steps.flatMap((s) => [s.startValue, s.endValue, 0]);
  const minVal = Math.min(...allVals);
  const maxVal = Math.max(...allVals);
  const span = Math.max(1, maxVal - minVal);
  const toY = (v: number) => padTop + ((maxVal - v) / span) * plotH;

  const colW = (width - padX * 2) / steps.length;
  const barW = Math.min(26, Math.max(12, colW * 0.62));

  return (
    <View style={styles.svgContainer}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line
          x1={padX}
          y1={toY(0)}
          x2={width - padX}
          y2={toY(0)}
          stroke="#475569"
          strokeWidth={1}
        />
        {steps.map((step, idx) => {
          const yTop = toY(Math.max(step.startValue, step.endValue));
          const yBot = toY(Math.min(step.startValue, step.endValue));
          const barH = Math.max(4, yBot - yTop);
          const x = padX + idx * colW + (colW - barW) / 2;

          return (
            <G key={`${step.label}-${idx}`}>
              <Rect x={x} y={yTop} width={barW} height={barH} rx={3} fill={step.color} />
              <SvgText
                x={x + barW / 2}
                y={yTop - 5}
                fill="#E2E8F0"
                fontSize="8.5"
                textAnchor="middle">
                {formatCompactMoney(step.amount, hideValues)}
              </SvgText>
              <SvgText
                x={x + barW / 2}
                y={height - 10}
                fill="#94A3B8"
                fontSize="8"
                textAnchor="middle">
                {formatAxisLabel(step.label, 8)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

export function SvgScatterChart({
  points,
  height = 190,
  hideValues = false,
}: {
  points: ScatterPlotPoint[];
  height?: number;
  hideValues?: boolean;
}) {
  if (points.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>Sem pontos mensais para dispersão.</Text>
      </View>
    );
  }

  const width = 320;
  const padTop = 18;
  const padBottom = 30;
  const padLeft = 42;
  const padRight = 16;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxX = Math.max(100, ...points.map((p) => p.x));
  const maxY = Math.max(100, ...points.map((p) => p.y));

  const toX = (x: number) => padLeft + (x / maxX) * plotW;
  const toY = (y: number) => padTop + (1 - y / maxY) * plotH;

  return (
    <View style={styles.svgContainer}>
      <Svg width="100%" height={height} viewBox={`0 0 ${width} ${height}`}>
        <Line
          x1={padLeft}
          y1={padTop}
          x2={padLeft}
          y2={padTop + plotH}
          stroke="#475569"
          strokeWidth={1}
        />
        <Line
          x1={padLeft}
          y1={padTop + plotH}
          x2={width - padRight}
          y2={padTop + plotH}
          stroke="#475569"
          strokeWidth={1}
        />
        <Line
          x1={padLeft}
          y1={padTop + plotH}
          x2={width - padRight}
          y2={padTop}
          stroke="#334155"
          strokeDasharray="4,4"
          strokeWidth={1}
        />

        <SvgText x={4} y={padTop + 6} fill="#94A3B8" fontSize="8.5">
          {formatCompactMoney(maxY, hideValues)}
        </SvgText>
        <SvgText x={width - padRight - 14} y={height - 8} fill="#94A3B8" fontSize="8.5">
          {formatCompactMoney(maxX, hideValues)}
        </SvgText>
        <SvgText x={padLeft + plotW / 2} y={height - 8} fill="#64748B" fontSize="8.5" textAnchor="middle">
          Renda Mensal (X) →
        </SvgText>

        {points.map((p, idx) => (
          <G key={`${p.label}-${idx}`}>
            <Circle
              cx={toX(p.x)}
              cy={toY(p.y)}
              r={5}
              fill={p.y > p.x ? '#EF4444' : '#38BDF8'}
              opacity={0.85}
            />
          </G>
        ))}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  emptyBox: {
    paddingVertical: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    color: '#94A3B8',
    fontSize: 13,
    textAlign: 'center',
  },
  svgContainer: {
    width: '100%',
    alignItems: 'center',
  },
  pieWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  legendList: {
    flex: 1,
    gap: 6,
  },
  legendRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendName: {
    flex: 1,
    color: '#E2E8F0',
    fontSize: 12,
  },
  legendPct: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  inlineLegend: {
    flexDirection: 'row',
    gap: 16,
    marginBottom: 8,
    paddingHorizontal: 8,
  },
  inlineLegendText: {
    color: '#CBD5E1',
    fontSize: 12,
  },
});
