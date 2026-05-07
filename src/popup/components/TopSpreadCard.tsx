import type { ReactNode } from 'react';
import { motion } from 'framer-motion';

export default function TopSpreadCard({
  title,
  value,
  hint,
  icon,
  tone = 'green'
}: {
  title: string;
  value: string;
  hint: string;
  icon: ReactNode;
  tone?: 'green' | 'blue' | 'yellow' | 'red';
}) {
  const colors = {
    green: 'text-radar-green border-radar-green/20 bg-radar-green/10',
    blue: 'text-radar-blue border-radar-blue/20 bg-radar-blue/10',
    yellow: 'text-radar-yellow border-radar-yellow/20 bg-radar-yellow/10',
    red: 'text-radar-red border-radar-red/25 bg-radar-red/10'
  };

  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="glass-panel rounded-lg p-4">
      <div className="mb-4 flex items-center justify-between">
        <div className="metric-label">{title}</div>
        <span className={`grid h-9 w-9 place-items-center rounded-md border ${colors[tone]}`}>{icon}</span>
      </div>
      <div className="metric-value text-2xl">{value}</div>
      <div className="mt-1 truncate text-xs text-slate-400">{hint}</div>
    </motion.div>
  );
}
