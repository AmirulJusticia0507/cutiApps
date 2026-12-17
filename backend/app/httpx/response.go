package httpx

import "github.com/gin-gonic/gin"

type response struct {
	Success bool   `json:"success"`
	Code    int    `json:"code"`
	Data    any    `json:"data,omitempty"`
	Message string `json:"message,omitempty"`
}

// Error mengirim respons error konsisten.
func Error(c *gin.Context, code int, message string) {
	c.AbortWithStatusJSON(code, response{Success: false, Code: code, Message: message})
}

// OK mengirim respons sukses.
func OK(c *gin.Context, code int, data any) {
	c.JSON(code, response{Success: true, Code: code, Data: data})
}
