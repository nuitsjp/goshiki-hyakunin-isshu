import csv from './data/hyakunin_isshu_with_ruby.csv?raw'
import readings from './data/readings.json'
import type { Color, Poem } from './game'

export function catalog(timings: Poem['timing'][]): Poem[] {
  return csv
    .trim()
    .split(/\r?\n/)
    .slice(1)
    .map((line, i) => {
      const [color, , , , written, , originalKey] = line.split(',')
      const upper = readings[i][0]
      // 原本のルビ混入と「を」の脱字は配札時だけ補正する。
      const lower = written.replace('知[し]', 'し').replace('けふかぎりの', 'けふをかぎりの')
      return {
        id: i + 1,
        color: color as Color,
        upper,
        lower,
        key: upper.slice(0, originalKey.length),
        timing: timings[i],
      }
    })
}
