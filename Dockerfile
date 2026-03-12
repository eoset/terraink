# syntax=docker/dockerfile:1

########## BUILD ##########
FROM node:20-bookworm AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build


########## RUNTIME ##########
FROM nginx:1.27-alpine AS runtime
WORKDIR /usr/share/nginx/html

COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist ./

EXPOSE 7200
CMD ["nginx", "-g", "daemon off;"]