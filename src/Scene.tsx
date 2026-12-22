import { useId } from 'react'
import art from './data/scroll.json'
import s from './Scene.module.css'

// 歌ごとに山の重なり、光の位置、岸辺の形を変えて重ねる。
export function Scene({ id, stars }: { id: number; stars: number }) {
  const ink = useId()
  const [number, , , theme] = art[id - 1]
  const is = (names: string) => names.split(' ').includes(String(theme))
  const snow = is('雪 富士')
  const flowers = is('桜 花')
  const night = is('月 夜 火 橋 鳥')
  const water = is('浜 波 岩 川 滝 舟 橋 霧 富士 紅葉')
  const autumn = is('紅葉 鹿 稲')
  const top = night
    ? '#283852'
    : snow
      ? '#749abc'
      : flowers
        ? '#86b7c3'
        : is('空 朝 山')
          ? '#70b7ba'
          : '#df9460'
  const light = night ? '#b1b6bd' : snow ? '#fff9ee' : '#fff1ce'
  const dark = night ? '#14283c' : '#203f46'
  const land = snow ? '#e4edf0' : autumn ? '#bc532c' : flowers ? '#587e71' : '#45736c'
  const x = 145 + ((id * 97) % 410)
  const peak = 320 + ((id * 61) % 135)
  const scatter = Array.from({ length: 22 }, (_, i) => i)
  return (
    <div className={s.picture} data-stars={stars}>
      <svg viewBox="0 0 720 320" role="img" aria-label={`${String(theme)}の風景　第${number}番`}>
        <defs>
          <linearGradient id={`${ink}sky`} x2="0" y2="1">
            <stop stopColor={top} />
            <stop offset="1" stopColor={light} />
          </linearGradient>
          <linearGradient id={`${ink}lake`} x2="0.15" y2="1">
            <stop stopColor={water ? '#80b8bc' : land} />
            <stop offset="1" stopColor={water ? '#1b6576' : dark} />
          </linearGradient>
          <path
            id={`${ink}pine`}
            d="M0 0 L-12 24 -5 22 -19 42 -8 39 -24 56 -2 52 -2 62 2 62 2 53 23 56 10 39 19 42 6 22 12 24Z"
          />
          <path id={`${ink}leaf`} d="M0 8 L-1 2 -10 1 -6 -2 -11 -9 -3 -6 0 -15 3 -6 10 -9 7 -2 11 1 1 2Z" />
        </defs>
        <rect width="720" height="320" fill={`url(#${ink}sky)`} />
        <circle cx={x} cy={64 + (id % 6) * 6} r="39" fill={night ? '#fff4cf' : '#ffe8b0'} />
        <g opacity=".66" fill="#fff5d9">
          {[0, 1, 2].map((i) => (
            <path
              key={i}
              transform={`translate(${((id * 43 + i * 245) % 820) - 165} ${45 + i * 33})`}
              d="M0 0 Q45 -4 72 -12 T138 -10 Q144 -7 211 -5 L110 0 89 5H34Z"
            />
          ))}
        </g>
        <path
          d={`M0 115 L84 83 176 135 230 121 ${peak} 69 551 127 615 94 720 115 V275H0Z`}
          fill="#657d86"
          opacity=".52"
        />
        {is('富士') ? (
          <g>
            <path d="M105 210Q300 138 375 58L451 58Q520 143 710 200" fill="#31557a" />
            <path d="M314 113L375 58H451L513 116L449 90L459 106L418 83L394 103L385 89Z" fill="#fffef0" />
          </g>
        ) : (
          <path
            d={`M-20 184Q76 ${88 + (id % 9) * 6} 156 143T344 150Q420 181 523 140T750 108V280H-20Z`}
            fill={land}
          />
        )}
        <path d="M0 146Q120 139 219 183Q328 224 510 174Q632 144 720 167V253H0Z" fill={dark} opacity=".72" />
        {is('滝') && <path d="M304 142Q350 165 404 151Q386 190 411 250H301Q331 203 304 142" fill={light} />}
        <path d="M0 193Q144 215 305 202T720 192V320H0Z" fill={`url(#${ink}lake)`} />
        {water && (
          <g fill="none" stroke="#fff6d5" opacity=".65" strokeWidth="2">
            {scatter.map((i) => (
              <path key={i} d={`M${(i * 151 + id * 19) % 674} ${209 + i * 5}q24 -3 ${30 + (i % 5) * 16} 1`} />
            ))}
          </g>
        )}
        {is('橋 関') && (
          <path
            d="M209 213Q348 83 520 214M209 191Q348 61 520 192M288 142V204M425 139V206M352 110V139"
            fill="none"
            stroke="#993f24"
            strokeWidth="9"
          />
        )}
        {is('舟 浜 波') && (
          <g transform={`translate(${225 + (id % 7) * 32} 238)`}>
            <path d="M-66 -7Q0 4 66 -7L45 6H-46Z" fill={dark} />
            <path d="M0 -5V-94L-51 -13Z" fill="#ffedc9" />
            <path d="M4 -78L30 -29L4 -23Z" fill="#f5d7ac" />
          </g>
        )}
        {is('岩') && <path d="M189 259l40 -38 56 5 34 39ZM382 218l59 -47 57 4 39 50Z" fill={dark} />}
        {is('宮 関 稲 山 雪 朝 夜') && (
          <g transform={`translate(${110 + (id % 5) * 82} 0)`}>
            <rect x="20" y="176" width="88" height="40" fill="#bb7241" />
            <path fill={dark} d="M0 182L49 146H88L132 182ZM32 182H49V216H32ZM58 182H75V216H58Z" />
            <path d="M79 184h19v18h-19Z" fill="#ffdb8a" />
          </g>
        )}
        <path
          d={`M0 201Q100 209 246 280T530 282L720 ${190 + (id % 7) * 11}V320H0Z`}
          fill={snow ? '#fff9ed' : dark}
        />
        {[0, 1, 2, 3, 4].map((i) => (
          <use
            key={i}
            href={`#${ink}pine`}
            transform={`translate(${i < 2 ? 35 + i * 60 : 510 + i * 44} ${[69, 141, 198, 134, 97][i]}) scale(${[2.5, 1.6, 0.95, 1.55, 2.1][i]})`}
            fill={i % 2 ? land : dark}
          />
        ))}
        {(flowers || is('紅葉')) && (
          <g>
            <path
              d="M0 244Q98 191 106 99L30 26M105 108Q185 119 293 47M127 103L152 25"
              stroke="#513532"
              strokeWidth="15"
              fill="none"
            />
            {scatter.map((i) => (
              <circle
                key={i}
                cx={18 + ((i * 67) % 267)}
                cy={21 + ((i * 19) % 70)}
                r={20 + (i % 6) * 3}
                fill={flowers ? (i % 2 ? '#fff4ea' : '#f4afaf') : i % 2 ? '#e96333' : '#a53022'}
              />
            ))}
          </g>
        )}
        {is('鹿') && (
          <path
            d="M237 249l-5 35h5l7 -30 38 -3 4 34h5l2 -46 17 -20 18 -2 -13 -9 -14 -20 5 19 -15 -7 6 15 -17 17 -40 0 -15 -8Z"
            fill="#b66d3d"
          />
        )}
        {is('霧 雪') && (
          <g fill="#fdf9e5" opacity=".65">
            <path d="M0 180Q130 135 305 172T720 169L720 180Q540 204 355 180T0 208Z" />
            <path d="M150 238Q300 202 618 238Z" />
          </g>
        )}
        {is('空 鳥 風') &&
          [0, 1, 2].map((i) => (
            <path
              key={i}
              d="M0 0Q16 -2 27 13Q35 -3 60 -6Q33 6 27 22Q16 5 0 0"
              transform={`translate(${334 + 70 * i} ${93 - i * 23})`}
              fill={dark}
            />
          ))}
        {is('稲 野 露') &&
          scatter.map((i) => (
            <path
              key={i}
              stroke="#efc477"
              strokeWidth="4"
              d={`M${i * 34} 324q-3 -53 20 -73l17 18`}
              fill="none"
            />
          ))}
        {is('火') && (
          <path fill="#ff9338" d="M294 281q-26 -34 11 -67l2 -45q29 23 34 62l14 -21q30 47 -5 71Z" />
        )}
        <g>
          {scatter.map((i) => (
            <g key={i} transform={`translate(${(id * 71 + i * 113) % 720} ${(i * 83) % 296})`}>
              <g
                className={s.drift}
                style={{ animationDelay: `-${i * 0.73}s`, animationDuration: `${5 + (i % 5)}s` }}
              >
                {is('紅葉 鹿') ? (
                  <use href={`#${ink}leaf`} fill={i % 2 ? '#eb532c' : '#ffba55'} />
                ) : (
                  <ellipse
                    rx={flowers ? 6 : 2.3}
                    ry={is('雨') ? 14 : 3.6}
                    fill={flowers ? '#ffd0cb' : is('火') ? '#fbbb54' : '#fff9dd'}
                    opacity=".85"
                  />
                )}
              </g>
            </g>
          ))}
        </g>
      </svg>
    </div>
  )
}
