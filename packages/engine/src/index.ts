export * from "./types.js";
export { bundledRules, setRulePack, getRulePack, getRegimeRules, listYears, SUPPORTED_SCHEMA } from "./rules.js";
export { roundAmount } from "./rounding.js";
export { computeTax, slabTax, slabsFor, type TaxBreakdown, type TaxOptions } from "./tax.js";
export { computeRelief89, type ArrearYear, type Relief89Input, type Relief89Result, type TableARow } from "./relief.js";
export { computeStatement, hraExemption, type StatementInput, type StatementResult, type SalaryInput, type DeductionsInput, type HousePropertyInput, type OtherIncomeInput } from "./statement.js";
export type * from "./statement.js";
export { validateRulePack, diffRulePacks, type RuleChange } from "./pack.js";
