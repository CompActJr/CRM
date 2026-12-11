import * as localidadesService from '../services/localidades.service.js'

export const list = (_request, response, next) => {
  try {
    response.json(localidadesService.listLocalidades())
  } catch (error) {
    next(error)
  }
}

export const parseGoogleMaps = async (request, response, next) => {
  try {
    const result = await localidadesService.parseGoogleMapsAndNome(request.body)
    response.json(result)
  } catch (error) {
    next(error)
  }
}

