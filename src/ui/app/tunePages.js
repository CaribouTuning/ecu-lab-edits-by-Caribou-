/**
 * TUNE's pages, in the order its sidebar lists them. This is the switcher inside the TUNE tab;
 * the top-level destinations are AppShell.jsx's NAV_ITEMS.
 */

import { Activity, Crosshair, Droplets, Flame, Fuel, Gauge, Grid3x3, RotateCw, ShieldAlert, Timer, Zap } from 'lucide-react';

export const TUNE_VIEWS = [
  // `label` is how the advisor's and the pull log's copy names the page ("TUNE › SPARK");
  // `name` is the tab's own, the way tuning software names its worksheets.
  { id: 'airflow', label: 'AIRFLOW', name: 'Airflow (VE)', short: 'VE', icon: Grid3x3, row: 0 },
  { id: 'spark', label: 'SPARK', name: 'Spark', icon: Zap, row: 0 },
  { id: 'fuel', label: 'FUEL', name: 'Fuel', icon: Droplets, row: 0 },
  { id: 'injectors', label: 'INJECTORS', name: 'Injectors', icon: Fuel, row: 0 },
  { id: 'sensors', label: 'SENSORS', name: 'Sensors', icon: Activity, row: 0 },
  { id: 'boost', label: 'BOOST', name: 'Boost', icon: Gauge, row: 1 },
  { id: 'vvt', label: 'VVT', name: 'Cam timing', short: 'Cams', icon: RotateCw, row: 1 },
  { id: 'idle', label: 'IDLE', name: 'Idle', icon: Timer, row: 1 },
  { id: 'protect', label: 'PROTECT', name: 'Protection', icon: ShieldAlert, row: 1 },
  { id: 'torque', label: 'TORQUE', name: 'Torque', icon: Crosshair, row: 1 },
  // Its own row, and only with a kit fitted — the way real ECU software shows its
  // nitrous tables once nitrous is enabled.
  { id: 'nitrous', label: 'NITROUS', name: 'Nitrous', icon: Flame, row: 2 },
];
