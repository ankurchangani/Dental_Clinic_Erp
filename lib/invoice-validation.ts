import { z } from 'zod'

export type InvoiceItemErrorCode = 'errDescription' | 'errQuantity' | 'errUnitPrice'
export type InvoiceItemField = 'description' | 'quantity' | 'unitPrice'

export interface InvoiceItemInput {
  id?: string
  treatmentId?: string | null
  description?: string | null
  quantity?: number | string | null
  unitPrice?: number | string | null
  taxable?: boolean | null
}

export interface NormalizedInvoiceItem {
  treatmentId: string | null
  description: string
  quantity: number
  unitPrice: number
  taxable: boolean
}

export interface InvoiceItemValidationIssue {
  index: number
  id?: string
  field: InvoiceItemField
  code: InvoiceItemErrorCode
  message: string
}

export const INVOICE_ITEM_ERROR_MESSAGES: Record<InvoiceItemErrorCode, string> = {
  errDescription: 'All items must have a description',
  errQuantity: 'Quantity must be greater than 0',
  errUnitPrice: 'Unit price cannot be negative',
}

export const invoiceItemSchema = z.object({
  treatmentId: z
    .string()
    .trim()
    .min(1)
    .nullable()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : null)),
  description: z
    .string({ error: INVOICE_ITEM_ERROR_MESSAGES.errDescription })
    .trim()
    .min(1, INVOICE_ITEM_ERROR_MESSAGES.errDescription),
  quantity: z.coerce
    .number({ error: INVOICE_ITEM_ERROR_MESSAGES.errQuantity })
    .finite(INVOICE_ITEM_ERROR_MESSAGES.errQuantity)
    .positive(INVOICE_ITEM_ERROR_MESSAGES.errQuantity),
  unitPrice: z.coerce
    .number({ error: INVOICE_ITEM_ERROR_MESSAGES.errUnitPrice })
    .finite(INVOICE_ITEM_ERROR_MESSAGES.errUnitPrice)
    .min(0, INVOICE_ITEM_ERROR_MESSAGES.errUnitPrice),
  taxable: z
    .boolean()
    .nullable()
    .optional()
    .transform((v) => v !== false),
})

export interface TreatmentDescriptionSource {
  description?: string | null
  treatmentNo?: string | null
  chiefComplaint?: string | null
  diagnosis?: string | null
  procedure?: {
    name?: string | null
    code?: string | null
  } | null
}

/**
 * Resolves a non-empty invoice item description for a clinical treatment,
 * prioritizing explicit treatment/procedure names and safely falling back
 * before any empty or placeholder string reaches the invoice form or database.
 */
export function resolveTreatmentDescription(treatment: TreatmentDescriptionSource): string {
  const procName =
    typeof treatment.procedure?.name === 'string' ? treatment.procedure.name.trim() : ''
  const procCode =
    typeof treatment.procedure?.code === 'string' ? treatment.procedure.code.trim() : ''
  const procedureLabel = procName ? (procCode ? `${procName} (${procCode})` : procName) : ''

  const rawDesc = typeof treatment.description === 'string' ? treatment.description.trim() : ''
  if (rawDesc && rawDesc !== '()' && !(rawDesc === 'Treatment' && procedureLabel)) {
    return rawDesc
  }

  if (procedureLabel) {
    return procedureLabel
  }

  const complaint =
    typeof treatment.chiefComplaint === 'string' ? treatment.chiefComplaint.trim() : ''
  if (complaint) {
    return complaint
  }

  const diagnosis = typeof treatment.diagnosis === 'string' ? treatment.diagnosis.trim() : ''
  if (diagnosis) {
    return diagnosis
  }

  const treatmentNo = typeof treatment.treatmentNo === 'string' ? treatment.treatmentNo.trim() : ''
  return treatmentNo ? `Treatment (${treatmentNo})` : 'Treatment'
}

export interface ValidateInvoiceItemsResult {
  valid: boolean
  items: NormalizedInvoiceItem[]
  errors: InvoiceItemValidationIssue[]
  itemErrorsById: Record<string, Partial<Record<InvoiceItemField, InvoiceItemErrorCode>>>
}

/**
 * Validates and normalizes invoice items using consistent field names
 * (`treatmentId`, `description`, `quantity`, `unitPrice`, `taxable`) across
 * frontend form submission and backend API persistence.
 */
export function validateInvoiceItems(rawItems: unknown): ValidateInvoiceItemsResult {
  if (!Array.isArray(rawItems) || rawItems.length === 0) {
    return {
      valid: false,
      items: [],
      errors: [],
      itemErrorsById: {},
    }
  }

  const normalized: NormalizedInvoiceItem[] = []
  const errors: InvoiceItemValidationIssue[] = []
  const itemErrorsById: Record<string, Partial<Record<InvoiceItemField, InvoiceItemErrorCode>>> = {}

  const recordIssue = (
    index: number,
    id: string | undefined,
    field: InvoiceItemField,
    code: InvoiceItemErrorCode
  ) => {
    errors.push({
      index,
      id,
      field,
      code,
      message: INVOICE_ITEM_ERROR_MESSAGES[code],
    })
    if (id) {
      itemErrorsById[id] = {
        ...itemErrorsById[id],
        [field]: code,
      }
    }
  }

  rawItems.forEach((raw, index) => {
    const candidate = (raw && typeof raw === 'object' ? raw : {}) as InvoiceItemInput
    const id = typeof candidate.id === 'string' ? candidate.id : undefined

    const description =
      typeof candidate.description === 'string' ? candidate.description.trim() : ''
    if (!description) {
      recordIssue(index, id, 'description', 'errDescription')
    }

    const quantity =
      candidate.quantity === '' || candidate.quantity === null || candidate.quantity === undefined
        ? NaN
        : Number(candidate.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      recordIssue(index, id, 'quantity', 'errQuantity')
    }

    const unitPrice =
      candidate.unitPrice === '' ||
      candidate.unitPrice === null ||
      candidate.unitPrice === undefined
        ? NaN
        : Number(candidate.unitPrice)
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      recordIssue(index, id, 'unitPrice', 'errUnitPrice')
    }

    const treatmentId =
      typeof candidate.treatmentId === 'string' && candidate.treatmentId.trim().length > 0
        ? candidate.treatmentId.trim()
        : null

    normalized.push({
      treatmentId,
      description,
      quantity: Number.isFinite(quantity) ? quantity : 0,
      unitPrice: Number.isFinite(unitPrice) ? unitPrice : 0,
      taxable: candidate.taxable !== false,
    })
  })

  return {
    valid: errors.length === 0,
    items: normalized,
    errors,
    itemErrorsById,
  }
}
