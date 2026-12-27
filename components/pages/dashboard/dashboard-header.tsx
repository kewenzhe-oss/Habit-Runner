interface DashboardHeaderProps {
  heading: string
  text?: string | null
  children?: React.ReactNode
}

export function DashboardHeader({
  heading,
  text,
  children,
}: DashboardHeaderProps) {
  return (
    <div className="flex flex-col items-center justify-between gap-4 px-2 text-center md:flex-row md:text-left">
      <div className="grid gap-1">
        <h1 className="text-ui-page font-bold [overflow-wrap:anywhere]">
          {heading}
        </h1>
        {text && (
          <p className="text-pretty text-ui-body text-muted-foreground [overflow-wrap:anywhere]">
            {text}
          </p>
        )}
      </div>
      {children}
    </div>
  )
}
