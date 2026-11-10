/**
 * PRINTER_GATEWAY (story 005/002, SC-1): how WeighingMS prints a ticket and reads the printer's
 * status for the strip. A real printer integration replaces only the adapter (A-04).
 */

/** A print-ready ticket (plan decision 1). Composed from the weighing records in bolt 015. */
export interface PrintTicket {
  batchId: string;
  header: string;
  lines: string[];
  barcode: { symbology: 'CODE128'; data: string };
}

export interface PrintReceipt {
  ticketId: string;
  batchId: string;
  receivedAt: string;
  /** The rendered preview of what was printed. */
  content: string;
}

export interface PrinterStatus {
  online: boolean;
}

export interface PrinterGateway {
  /**
   * Prints one ticket; every call is a new job. Raises PRINTER_UNAVAILABLE when the printer can't
   * print (retry later), or VALIDATION_FAILED when it rejects the ticket (retrying can't help).
   */
  printTicket(ticket: PrintTicket): Promise<PrintReceipt>;
  /** Raises PRINTER_UNAVAILABLE when the printer service cannot be reached. */
  getStatus(): Promise<PrinterStatus>;
}

export const PRINTER_GATEWAY = Symbol('PRINTER_GATEWAY');
