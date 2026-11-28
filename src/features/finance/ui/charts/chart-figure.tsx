import { Info } from 'lucide-react'
import { useId, useState, type ReactNode } from 'react'

import { Button } from '@/components/ui/button'

type ChartFigureProps = {
  title: string
  description?: string
  /** Esconde a descrição atrás de um botão de informação ao lado do título. */
  descriptionToggle?: boolean
  /** Controles (ex.: seletor) mostrados entre o título e o gráfico. */
  controls?: ReactNode
  children: ReactNode
  tableHeaders: readonly string[]
  /** Linhas da tabela equivalente; a primeira coluna é texto, as demais são números. */
  tableRows: readonly { key: string; cells: readonly string[] }[]
}

/**
 * Moldura de um gráfico: `figure` com `figcaption` e, sempre, a tabela equivalente num
 * `details` ("Ver como tabela"), para leitores de tela e para quem prefere números.
 */
export function ChartFigure({
  title,
  description,
  descriptionToggle = false,
  controls,
  children,
  tableHeaders,
  tableRows,
}: ChartFigureProps) {
  const [infoOpen, setInfoOpen] = useState(false)
  const infoId = useId()
  const showDescription = description !== undefined && (!descriptionToggle || infoOpen)

  return (
    <figure className="min-w-0">
      <figcaption>
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-2xl leading-tight font-normal">{title}</h3>
          {description !== undefined && descriptionToggle ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Sobre ${title}`}
              aria-expanded={infoOpen}
              aria-controls={infoId}
              className="-mr-2 text-muted-foreground"
              onClick={() => {
                setInfoOpen((open) => !open)
              }}
            >
              <Info aria-hidden="true" />
            </Button>
          ) : null}
        </div>
        <span
          id={infoId}
          hidden={!showDescription}
          className="mt-1 block text-sm text-muted-foreground"
        >
          {description}
        </span>
      </figcaption>
      {controls ? <div className="mt-3">{controls}</div> : null}
      <div className="mt-4">{children}</div>
      <details className="mt-3 text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center text-primary-ink underline-offset-4 hover:underline">
          Ver como tabela
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-max text-left">
            <caption className="sr-only">{title}</caption>
            <thead>
              <tr className="border-b border-border">
                {tableHeaders.map((header, index) => (
                  <th
                    key={header}
                    scope="col"
                    className={`py-2 pr-4 font-medium ${index === 0 ? '' : 'text-right'}`}
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {tableRows.map((row) => (
                <tr key={row.key} className="border-b border-border last:border-b-0">
                  {row.cells.map((cell, index) => (
                    <td
                      key={`${String(index)}:${cell}`}
                      className={`py-2 pr-4 ${index === 0 ? '' : 'text-right font-mono'}`}
                    >
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}
