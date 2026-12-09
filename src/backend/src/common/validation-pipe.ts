import { ValidationPipe } from '@nestjs/common';
import { ValidationError } from 'class-validator';
import { DomainError } from './domain-error';

export interface FieldError {
  field: string;
  message: string;
}

const CONSTRAINT_MESSAGES: Record<string, string> = {
  isDefined: 'es obligatorio',
  isNotEmpty: 'no debe estar vacío',
  isString: 'debe ser texto',
  isCalendarDate: 'debe ser una fecha válida',
  isEmail: 'debe ser un correo válido',
  isUuid: 'debe ser un uuid',
  isInt: 'debe ser un entero',
  min: 'debe ser mayor o igual a cero',
  isArray: 'debe ser una lista',
  arrayNotEmpty: 'no debe estar vacío',
  passengerCount: 'debe incluir un nombre por boleto',
  atLeastOneTicket: 'debe solicitar al menos un boleto',
  uniqueTicketType: 'no debe repetir un tipo de boleto',
  nameMaxLength: 'no debe exceder 100 caracteres',
  emailMaxLength: 'no debe exceder 254 caracteres',
  paymentToken: 'es obligatorio',
};

export function fieldErrors(
  errors: ValidationError[],
  parent = '',
): FieldError[] {
  const details: FieldError[] = [];

  for (const error of errors) {
    const field = parent ? `${parent}.${error.property}` : error.property;
    if (error.constraints) {
      for (const constraint of Object.keys(error.constraints)) {
        details.push({
          field,
          message: CONSTRAINT_MESSAGES[constraint] ?? 'es inválido',
        });
      }
    }
    if (error.children && error.children.length > 0) {
      details.push(...fieldErrors(error.children, field));
    }
  }

  return details;
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    exceptionFactory: (errors: ValidationError[]) =>
      new DomainError('VALIDATION_ERROR', fieldErrors(errors)),
  });
}
