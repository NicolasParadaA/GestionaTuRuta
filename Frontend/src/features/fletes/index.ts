export { getDefaultOfflineFletesService } from './data/offlineService'
export { useExpensesQuery, useTripsQuery } from './data/queries'
export { monthlyExpenseChartOf } from './domain/expenseChart'
export { monthlyProfitChartOf } from './domain/freightProfit'
export { monthlySummaryOf } from './domain/monthlySummary'
export { latestDraftOf, tripCountsOf } from './domain/tripStatus'
export { countLabelOf } from './ui/display'
export { MonthlyExpenseChartCard } from './ui/MonthlyExpenseChartCard'
export { OfflineAppStatus } from './ui/OfflineAppStatus'
export { OfflineStatusBanner } from './ui/OfflineStatusBanner'

// Lazy screen loaders are the public-index mechanism that preserves per-screen code
// splitting; keep them as dynamic imports instead of replacing them with direct re-exports.
export const loadTripListScreen = () => import('./ui/TripListScreen')
export const loadFinishedTripsScreen = () => import('./ui/TripListScreen')
export const loadNewTripScreen = () => import('./ui/NewTripScreen')
export const loadEditTripScreen = () => import('./ui/EditTripScreen')
export const loadExpensesScreen = () => import('./ui/ExpensesScreen')
export const loadTrashScreen = () => import('./ui/TrashScreen')
export const loadUtilityScreen = () => import('./ui/UtilityScreen')
export const loadCreditsScreen = () => import('./ui/CreditsScreen')
