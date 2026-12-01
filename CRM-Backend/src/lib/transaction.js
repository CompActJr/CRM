// As transações interativas que encadeiam várias queries usam margem
// confortável acima do padrão de 5s do Prisma.
export const TransactionOptions = {
  maxWait: 10000,
  timeout: 20000,
}
