import {  IsInt,  IsString ,IsOptional} from 'class-validator';

export class QueryResendBillingSubmissionBodyDto {
    RequestBillingsubmissionInfo?: SearchBillingBodyDto
  }
class SearchBillingBodyDto{

   @IsInt()
    @IsOptional()
    IdFrom:number

   @IsInt()
    @IsOptional()
    IdTo:number

    @IsString()
    @IsOptional()
    TransactionNo?: string;

    @IsString()
    @IsOptional()
    Claimnumber?: string;

    @IsString()
    @IsOptional()
    Batchnumber?: string;

  }