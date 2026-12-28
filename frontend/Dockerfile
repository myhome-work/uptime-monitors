FROM node:20-alpine AS builder 
WORKDIR /app
RUN npm install -g typescript 
COPY app.ts tsconfig.json ./
RUN tsc

FROM nginx:alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html style.css /usr/share/nginx/html/
COPY --from=builder /app/dist /usr/share/nginx/html/dist
EXPOSE 80
