import { IsNotEmpty } from 'class-validator';

export class DestinationsQueryDto {
  @IsNotEmpty()
  origin!: string;
}
