import { apiRequest } from './apiClient.js'

let localidadesCachePromise = null

export const fetchLocalidades = () => {
  if (!localidadesCachePromise) {
    localidadesCachePromise = apiRequest('/localidades').catch((error) => {
      localidadesCachePromise = null
      throw error
    })
  }
  return localidadesCachePromise
}

export const parseGoogleMapsLocation = (payload) =>
  apiRequest('/localidades/parse-google-maps', {
    method: 'POST',
    body: JSON.stringify(payload),
  })

