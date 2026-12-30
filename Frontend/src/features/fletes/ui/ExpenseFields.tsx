import { InputText } from 'primereact/inputtext'
import { effectiveDateOf, formatShortDate } from '../../../shared/lib/date'
import { formatDecimal, parseDecimal } from '../../../shared/lib/number'
import {
  expenseCategories,
  expenseCategoryErrorOf,
  expenseCategoryPlaceholder,
  isExpenseCategory,
  otherExpenseDescriptionErrorOf,
  otherExpenseDescriptionFallback,
  otherExpenseDescriptionMaxLength,
  type Expense,
} from '../domain/expense'
import { expenseCategoryLabels } from '../domain/expenseCategories'

type Props = {
  expense: Expense
  /** La fecha de entrega de este flete: la que el gasto sigue mientras no tenga una propia (S10). */
  tripDate: string
  onChange: (expense: Expense) => void
  /** `dialog` conserva el modal editable; las variantes de viaje son de solo lectura en la fecha. */
  variant?: 'dialog' | 'trip-mobile' | 'trip-desktop'
  /** Un flete terminado o un gasto protegido muestra todos los campos bloqueados. */
  readOnly?: boolean
}

/** Estilo nativo compartido por los selectores de gasto (flete y categoría). */
export const expenseSelectClass =
  'h-12 w-full min-w-0 rounded-md border border-gray-300 bg-white px-3 text-base text-gray-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 md:text-sm'

const condensedSelectClass =
  'min-h-10 w-full min-w-0 rounded-md border border-gray-300 bg-white px-2 text-sm text-gray-900 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100'

/** Campo obligatorio de descripción de un gasto «Otros», visible solo en esa categoría. */
function OtherDescriptionField({
  expense,
  onChange,
  readOnly,
  variant,
}: {
  expense: Expense
  onChange: (expense: Expense) => void
  readOnly: boolean
  variant: 'dialog' | 'trip-mobile' | 'trip-desktop'
}) {
  const error = otherExpenseDescriptionErrorOf(expense)
  const desktop = variant === 'trip-desktop'
  const dialog = variant === 'dialog'

  return (
    <div
      className={
        dialog
          ? 'grid gap-2 sm:col-span-2'
          : variant === 'trip-mobile'
            ? 'col-span-full grid gap-2'
            : 'grid gap-1'
      }
    >
      <label
        htmlFor={`${expense.id}-concept`}
        className={
          desktop
            ? 'text-xs leading-none font-medium text-gray-900'
            : dialog
              ? 'text-sm leading-none font-medium text-gray-900'
              : 'text-xs leading-none font-medium text-gray-900'
        }
      >
        Descripción del gasto Otros
      </label>
      <InputText
        id={`${expense.id}-concept`}
        className={
          desktop ? 'min-h-10 w-full min-w-0' : 'h-12 w-full min-w-0'
        }
        type="text"
        maxLength={otherExpenseDescriptionMaxLength}
        placeholder={otherExpenseDescriptionFallback}
        value={expense.concept}
        required
        aria-required="true"
        aria-invalid={error !== null ? true : undefined}
        disabled={readOnly}
        onChange={(event) => onChange({ ...expense, concept: event.currentTarget.value })}
      />
      <p className="text-xs text-gray-500">De 1 a 120 caracteres.</p>
      {error !== null && (
        <p role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  )
}

/**
 * Los casilleros compartidos por el modal de «Mis gastos» y las filas de gasto del editor del
 * flete: fecha, categoría, monto y «Por revisar». Se renderizan como hijos directos de la grilla
 * del contenedor; el selector de flete, que solo tiene el modal de «Mis gastos», queda en
 * `ExpenseDialog`. La categoría sale del catálogo estático y, cuando es «Otros», se muestra el
 * campo obligatorio de descripción que se guarda en `concept`.
 *
 * En el editor del flete la fecha es de solo lectura y muestra la fecha efectiva: la propia del
 * gasto o, si está vacía, la del viaje. Sigue guardándose `''` en ese caso para que el gasto siga
 * acompañando al viaje si mañana cambia su fecha.
 */
export function ExpenseFields({
  expense,
  tripDate,
  onChange,
  variant = 'dialog',
  readOnly = false,
}: Props) {
  /** Reemplaza un dato del gasto de esta fila y deja los demás como están. */
  const update = (patch: Partial<Expense>) => onChange({ ...expense, ...patch })
  const categoryError = expenseCategoryErrorOf(expense)
  const categorySelectValue =
    expense.category !== null && isExpenseCategory(expense.category) ? expense.category : ''

  if (variant === 'trip-mobile') {
    const dateLabel = formatShortDate(effectiveDateOf(expense.date, tripDate))

    return (
      <>
        <div className="grid gap-2">
          <label
            htmlFor={`${expense.id}-date`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Fecha del gasto
          </label>
          <InputText
            id={`${expense.id}-date`}
            className="h-12 w-full min-w-0"
            type="text"
            value={dateLabel}
            readOnly
            disabled={readOnly}
          />
        </div>

        <div className="col-span-full grid gap-2">
          <label
            htmlFor={`${expense.id}-amount`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Monto del gasto (CLP)
          </label>
          <InputText
            id={`${expense.id}-amount`}
            className="h-12 w-full min-w-0"
            type="text"
            inputMode="numeric"
            placeholder="Por completar"
            defaultValue={expense.amount === null ? '' : formatDecimal(expense.amount)}
            disabled={readOnly}
            onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
          />
        </div>

        <div className="grid gap-2">
          <label
            htmlFor={`${expense.id}-category`}
            className="text-xs leading-none font-medium text-gray-900"
          >
            Categoría del gasto
          </label>
          <select
            id={`${expense.id}-category`}
            className={expenseSelectClass}
            value={categorySelectValue}
            disabled={readOnly}
            aria-invalid={categoryError !== null ? true : undefined}
            aria-describedby={categoryError !== null ? `${expense.id}-category-error` : undefined}
            onChange={(event) => {
              const value = event.currentTarget.value
              update({ category: isExpenseCategory(value) ? value : null })
            }}
          >
            <option value="" disabled>
              {expenseCategoryPlaceholder}
            </option>
            {expenseCategories.map((category) => (
              <option key={category} value={category}>
                {expenseCategoryLabels[category]}
              </option>
            ))}
          </select>
          {categoryError !== null && (
            <p
              id={`${expense.id}-category-error`}
              role="alert"
              className="text-xs font-medium text-red-600"
            >
              {categoryError}
            </p>
          )}
        </div>

        {expense.category === 'other' && (
          <OtherDescriptionField
            expense={expense}
            onChange={onChange}
            readOnly={readOnly}
            variant="trip-mobile"
          />
        )}

        <div className="flex min-h-12 items-center gap-2">
          <input
            id={`${expense.id}-needs-review`}
            type="checkbox"
            checked={expense.needsReview}
            disabled={readOnly}
            onChange={(event) => update({ needsReview: event.currentTarget.checked })}
            className="h-5 w-5 accent-blue-600"
          />
          <label
            htmlFor={`${expense.id}-needs-review`}
            className="text-sm font-medium text-gray-900"
          >
            Por revisar
          </label>
        </div>
      </>
    )
  }

  if (variant === 'trip-desktop') {
    return (
      <>
        <InputText
          aria-label="Monto del gasto"
          className="min-h-10 w-full min-w-0"
          type="text"
          inputMode="numeric"
          placeholder="Monto"
          defaultValue={expense.amount === null ? '' : formatDecimal(expense.amount)}
          disabled={readOnly}
          onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
        />
        {expense.category === 'other' && (
          <OtherDescriptionField
            expense={expense}
            onChange={onChange}
            readOnly={readOnly}
            variant="trip-desktop"
          />
        )}

        <div className="grid grid-cols-2 gap-2">
          <div className="grid gap-1">
            <label
              htmlFor={`${expense.id}-category`}
              className="text-xs leading-none font-medium text-gray-900"
            >
              Categoría del gasto
            </label>
            <select
              id={`${expense.id}-category`}
              className={condensedSelectClass}
              value={categorySelectValue}
              disabled={readOnly}
              aria-invalid={categoryError !== null ? true : undefined}
              aria-describedby={categoryError !== null ? `${expense.id}-category-error` : undefined}
              onChange={(event) => {
                const value = event.currentTarget.value
                update({ category: isExpenseCategory(value) ? value : null })
              }}
            >
              <option value="" disabled>
                {expenseCategoryPlaceholder}
              </option>
              {expenseCategories.map((category) => (
                <option key={category} value={category}>
                  {expenseCategoryLabels[category]}
                </option>
              ))}
            </select>
            {categoryError !== null && (
              <p
                id={`${expense.id}-category-error`}
                role="alert"
                className="text-xs font-medium text-red-600"
              >
                {categoryError}
              </p>
            )}
          </div>
          <div className="flex min-h-10 items-center gap-2 self-end">
            <input
              id={`${expense.id}-needs-review`}
              type="checkbox"
              checked={expense.needsReview}
              disabled={readOnly}
              onChange={(event) => update({ needsReview: event.currentTarget.checked })}
              className="h-4 w-4 accent-blue-600"
            />
            <label
              htmlFor={`${expense.id}-needs-review`}
              className="text-xs font-medium text-gray-900"
            >
              Por revisar
            </label>
          </div>
        </div>
      </>
    )
  }

  return (
    <>
      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-date`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Fecha del gasto
        </label>
        {/*
         * Una fecha vacía no significa «no hay fecha»: significa «no la completé», y la fila se
         * resuelve con la fecha de su flete, igual que en el editor del flete. Por eso el valor
         * que se muestra es la del viaje mientras el gasto no tenga una propia, y basta con
         * escribir en la casilla para que ese gasto deje de seguirla; vaciarla lo vuelve a atar.
         *
         * Lo mostrado no se guarda: se guarda `''`, para que un gasto sin fecha propia siga
         * mostrando la fecha correcta si mañana cambia la del viaje.
         */}
        <InputText
          id={`${expense.id}-date`}
          className="h-12 w-full min-w-0"
          type="date"
          value={expense.date === '' ? tripDate : expense.date}
          disabled={readOnly}
          onChange={(event) => update({ date: event.currentTarget.value })}
        />
      </div>

      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-category`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Categoría del gasto
        </label>
        <select
          id={`${expense.id}-category`}
          className={expenseSelectClass}
          value={categorySelectValue}
          disabled={readOnly}
          aria-invalid={categoryError !== null ? true : undefined}
          aria-describedby={categoryError !== null ? `${expense.id}-category-error` : undefined}
          onChange={(event) => {
            const value = event.currentTarget.value
            update({ category: isExpenseCategory(value) ? value : null })
          }}
        >
          <option value="" disabled>
            {expenseCategoryPlaceholder}
          </option>
          {expenseCategories.map((category) => (
            <option key={category} value={category}>
              {expenseCategoryLabels[category]}
            </option>
          ))}
        </select>
        {categoryError !== null && (
          <p
            id={`${expense.id}-category-error`}
            role="alert"
            className="text-xs font-medium text-red-600"
          >
            {categoryError}
          </p>
        )}
      </div>

      {expense.category === 'other' && (
        <OtherDescriptionField
          expense={expense}
          onChange={onChange}
          readOnly={readOnly}
          variant="dialog"
        />
      )}

      <div className="grid gap-2">
        <label
          htmlFor={`${expense.id}-amount`}
          className="text-sm leading-none font-medium text-gray-900"
        >
          Monto del gasto (CLP)
        </label>
        <InputText
          id={`${expense.id}-amount`}
          className="h-12 w-full min-w-0"
          type="text"
          inputMode="numeric"
          placeholder="Por completar"
          defaultValue={expense.amount === null ? '' : formatDecimal(expense.amount)}
          disabled={readOnly}
          onChange={(event) => update({ amount: parseDecimal(event.currentTarget.value) })}
        />
      </div>

      <div className="flex min-h-12 items-center gap-2 sm:col-span-2">
        <input
          id={`${expense.id}-needs-review`}
          type="checkbox"
          checked={expense.needsReview}
          disabled={readOnly}
          onChange={(event) => update({ needsReview: event.currentTarget.checked })}
          className="h-5 w-5 accent-blue-600"
        />
        <label
          htmlFor={`${expense.id}-needs-review`}
          className="text-sm font-medium text-gray-900"
        >
          Por revisar
        </label>
      </div>
    </>
  )
}
