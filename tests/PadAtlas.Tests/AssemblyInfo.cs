// The tests run one at a time. Several change things the whole process shares (PADATLAS_HOME,
// PADATLAS_SYSTEM, MAME's program names), and the page tests share one web host and one browser.
[assembly: NotInParallel]
