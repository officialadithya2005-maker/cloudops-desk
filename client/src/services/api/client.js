  import axios from 'axios'

  export const apiClient = axios.create({
    baseURL: import.meta.env.VITE_API_BASE_URL || '',
    withCredentials: true,
    headers: {
      Accept: 'application/json',
    },
  })

  apiClient.interceptors.response.use(
    (response) => response,
    (error) => {
      const status = error.response?.status
      const message = error.response?.data?.error?.message
      const normalizedError = status
        ? new Error(
            status >= 500
              ? 'The server encountered an error. Please try again.'
              : (message || 'The request could not be completed.'),
          )
        : new Error('Unable to reach the server. Check your connection and try again.')
      normalizedError.status = status

      return Promise.reject(normalizedError)
    },
  )
