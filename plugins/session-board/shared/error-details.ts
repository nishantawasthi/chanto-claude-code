/** The message of a thrown Error, or the thrown value as text when it is not one. */
export const errorMessageOf = (error: unknown) => (error instanceof Error ? error.message : String(error))

/** True for an Error carrying this system error code, such as ESRCH or ECONNREFUSED. */
export const hasErrorCode = (error: unknown, code: string) => error instanceof Error && 'code' in error && error.code === code
