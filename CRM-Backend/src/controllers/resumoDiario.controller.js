import execResumoDiario from '../jobs/execResumoDiario.js'

export const gerar = async (_request, response, next) => {
  try {
    response.setHeader('Cache-Control', 'no-store')
    response.json(await execResumoDiario())
  } catch (error) {
    next(error)
  }
}