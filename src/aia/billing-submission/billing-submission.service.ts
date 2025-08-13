import { Injectable } from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { lastValueFrom } from 'rxjs'
import { catchError, map } from 'rxjs/operators';
import { HttpMessageDto } from '../../utils/dto/http-status-message.dto';
import { UtilsService } from '../../utils/utils.service';
import { prismaProgest } from '../../database/database';

import { QueryBillingSubmissionBodyDto } from './dto/query-billing-submission.dto';
import { QueryResendBillingSubmissionBodyDto } from './dto/query-resend-billing-submission.dto';
import { ResultBillingSubmissionDto, ResultAttachDocListInfoDto, InsuranceResult, InsuranceData } from './dto/result-billing-submission.dto';
import { truncate } from 'fs';

//import { DummyDataRespone1 } from './dummyRespone';
const newHttpMessageDto = new HttpMessageDto();
const AIA_APIURL = process.env.AIA_APIURL;
const AIA_APISecretkey = process.env.AIA_APISecretkey;
const AIA_APIHospitalCode = process.env.AIA_APIHospitalCode;
const AIA_APIHopitalUsername = process.env.AIA_APIHopitalUsername;
const AIA_APISubscription = process.env.AIA_APISubscription;
const API_CONTENTTYPE = process.env.API_CONTENTTYPE
@Injectable()
export class BillingSubmissionService {
  constructor(
    private readonly httpService: HttpService,
    private readonly utilsService: UtilsService
  ) { }

  async Billingsubmission(queryBillingSubmissionBodyDto: QueryBillingSubmissionBodyDto) {
    let xResultInfo;
    try {
      // console.log('666666')
      //queryBillingSubmissionBodyDto.PatientInfo.RefId ='AAA-12345'
      //queryBillingSubmissionBodyDto.PatientInfo.TransactionNo ='95ffe060-236c-4f35-b00c-a2ef9aa9e714'
      const RequesetBody = {

        xRefId: queryBillingSubmissionBodyDto.PatientInfo.RefId,
        xTransactionNo: queryBillingSubmissionBodyDto.PatientInfo.TransactionNo,
        xPID: queryBillingSubmissionBodyDto.PatientInfo.PID || '',
        xPassportnumber: queryBillingSubmissionBodyDto.PatientInfo.PassportNumber || '',
        xIdType: queryBillingSubmissionBodyDto.PatientInfo.IdType || '',
        xInsurerCode: queryBillingSubmissionBodyDto.PatientInfo.InsurerCode || null,
        xHN: queryBillingSubmissionBodyDto.PatientInfo.HN || '',
        xVN: queryBillingSubmissionBodyDto.PatientInfo.VN || '',
        xInvoiceNumber: queryBillingSubmissionBodyDto.PatientInfo.InvoiceNumber,
        xDocumenttypeCode: queryBillingSubmissionBodyDto.PatientInfo.DocumenttypeCode,
        xRunningdocument: queryBillingSubmissionBodyDto.PatientInfo.Runningdocument


      }


      const QueryCreateClaimDocumentDtoBody = {
        RefId: RequesetBody.xRefId,
        TransactionNo: RequesetBody.xTransactionNo,
        InsurerCode: 13, //RequesetBody.xInsurerCode,
        HN: RequesetBody.xHN,
        VN: RequesetBody.xVN,
        DocumentName: '',
        DocumenttypeCode: RequesetBody.xDocumenttypeCode,
        UploadedBy: '',
        Runningdocument: 0
      }

      const getListDocumentByTransection = await this.utilsService.getListDocumentBillingByTransactionNo(QueryCreateClaimDocumentDtoBody);

      if (Array.isArray(getListDocumentByTransection) && getListDocumentByTransection.length > 0) {

        let newResultAttachDocListInfoDto: ResultAttachDocListInfoDto[] = [];
        newResultAttachDocListInfoDto = await Promise.all(
          getListDocumentByTransection.map(async (doc) => {
            const EncryptDocument = await this.utilsService.EncryptAESECB(doc.Base64Data, AIA_APISecretkey);
            console.log(doc.DocName);
            return {
              Base64Data: EncryptDocument,
              DocName: doc.DocName,
            };
          })
        );
        const ObjAccessToken = await this.utilsService.requestAccessToken_AIA();
        const ObjAccessTokenKey = ObjAccessToken.accessTokenKey
        const apiURL = `${AIA_APIURL}/SmartClaim/submitBilling`;
        const xUsername = AIA_APIHopitalUsername;
        const xHospitalCode = await this.utilsService.EncryptAESECB(AIA_APIHospitalCode, AIA_APISecretkey);
        const xInsurerCode = RequesetBody.xInsurerCode;
        const xElectronicSignature = '';
        const xDataJsonType = 3;

        const body_DataJson = {}
        const body = {
          RefId: RequesetBody.xRefId,
          TransactionNo: RequesetBody.xTransactionNo,
          Username: xUsername,
          HospitalCode: xHospitalCode,
          InsurerCode: xInsurerCode,
          ElectronicSignature: xElectronicSignature,
          DataJsonType: xDataJsonType,
          DataJson: body_DataJson,
          InvoiceNumber: RequesetBody.xInvoiceNumber,
          AttachDocList: newResultAttachDocListInfoDto
        };
        //  console.log('-----')
        const headers = {
          'Content-Type': API_CONTENTTYPE,
          'Ocp-Apim-Subscription-Key': AIA_APISubscription,
          'Apim-Auth-Secure-Token': ObjAccessTokenKey
        };
        const responsefromAIA = await lastValueFrom(
          this.httpService
            .post(apiURL, body, { headers })
            .pipe(
              map((response) => response.data), // Return only the data part of the response
              catchError((error) => {
                console.error('Error from AIA API:', error.response?.data || error.message);
                throw new Error('Failed to call AIA API');
              })
            )
        );
        // const xDummyDataRespone1 =new DummyDataRespone1();
        // const responsefromAIA  =xDummyDataRespone1.res
        const responeInputcode = responsefromAIA.Result.Code
        //console.log(responsefromAIA)
        //const responeInputcode ='S'
        if (responeInputcode !== 'S') {
          this.addFormatHTTPStatus(newHttpMessageDto, 400, responsefromAIA.Result.MessageTh, responsefromAIA.Result.MessageTh)
        } else {
          let xInsuranceResult = new InsuranceResult();
          xInsuranceResult = {
            Code: responsefromAIA.Result.Code || '',
            Message: responsefromAIA.Result.Message || '',
            MessageTh: responsefromAIA.Result.MessageTh || '',
          }

          let xInsuranceData = new InsuranceData();
          xInsuranceData = {
            RefId: responsefromAIA.Data.RefId,
            TransactionNo: responsefromAIA.Data.TransactionNo,
            InsurerCode: responsefromAIA.Data.InsurerCode,
            BatchNumber: responsefromAIA.Data.BatchNumber || '',
            InvoiceNumber: responsefromAIA.Data.InvoiceNumber || '',

          }
          /// save to database

          const existingRecord = await prismaProgest.transactionclaim.findFirst({
            where: {
              refid: RequesetBody.xRefId,
              transactionno: RequesetBody.xTransactionNo,

            },
          });
          if (existingRecord) {

            await prismaProgest.transactionclaim.update({
              where: {
                id: existingRecord.id, // Use the ID of the existing record
              },
              data: {
                batchnumber: responsefromAIA.Data.BatchNumber,
                invoicenumber: responsefromAIA.Data.InvoiceNumber
              },
            });
          }


          xResultInfo = {
            InsuranceResult: xInsuranceResult,
            InsuranceData: xInsuranceData,
          }
          this.addFormatHTTPStatus(newHttpMessageDto, 200, '', '')
        }
      } else {
        this.addFormatHTTPStatus(newHttpMessageDto, 400, 'Billing file type not found.', 'Billing file type not found.')
      }

      let newResultBillingSubmissionDto = new ResultBillingSubmissionDto();
      newResultBillingSubmissionDto = {
        HTTPStatus: newHttpMessageDto,
        Result: xResultInfo
      }

      return newResultBillingSubmissionDto
    } catch (error) {
      console.log(error)
    }


  }
  async Resendbillingsubmission(queryResendBillingSubmissionBodyDto: QueryResendBillingSubmissionBodyDto) {
    try {
      // เริ่มด้วยการเรียก access token และตั้งค่าตัวแปรหลัก
      const ObjAccessToken = await this.utilsService.requestAccessToken_AIA();
      const ObjAccessTokenKey = ObjAccessToken.accessTokenKey;
      const apiURL = `${AIA_APIURL}/SmartClaim/submitBilling`;


      const RequesetBody = {
        xIdFrom: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.IdFrom,
        xIdTo: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.IdTo,
        xTransactionNo: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.TransactionNo,
        xclaimnumber: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.Claimnumber,
        xbatchnumber: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.Batchnumber,
      }

      const queryxIdFrom = RequesetBody.xIdFrom;
      const queryxIdTo = RequesetBody.xIdTo;
      const queryxTransactionNo = RequesetBody.xTransactionNo;
      const queryxclaimnumber = RequesetBody.xclaimnumber;
      const queryxbatchnumber = RequesetBody.xbatchnumber;

      const QueryRequestBillingsubmission = {
        ...(queryxIdFrom && queryxIdTo ? { id: { gte: queryxIdFrom, lte: queryxIdTo } } : {}),
        ...(queryxTransactionNo ? { transaction_no: queryxTransactionNo } : {}),
        ...(queryxclaimnumber ? { claimnumber: queryxclaimnumber } : {}),
        ...(queryxbatchnumber ? { batchnumber: queryxbatchnumber } : {}),
      };

      if (Object.keys(QueryRequestBillingsubmission).length === 0) {
        console.log('No query filters found, skipping database queries.');
        return;
      }

      console.log('1. get transaction_no from Request Billingsubmission');
      const whereRequest = Object.fromEntries(
        Object.entries(QueryRequestBillingsubmission).filter(([, value]) => value !== null && value !== undefined)
      );

      const RecordsRequestBillingsubmission = await prismaProgest.temp_request_billingsubmission.findMany({
        where: whereRequest,
        select: { transaction_no: true }
      });

      console.log('2. Validate TransactionNo');

      const transactionnolist = RecordsRequestBillingsubmission.map(r => r.transaction_no);

      if (transactionnolist.length === 0) {
        console.log('No transaction_no found, skipping transactionclaim query.');
        return;
      }

      const RecordsTransactionclaim = await prismaProgest.transactionclaim.findMany({
        where: {
          transactionno: { in: transactionnolist },
        }, select: {
          hn: true,
          vn: true,
          refid: true,
          transactionno: true,
        }
      });

      console.log('3. Find Documents ByTransaction');

      const RecordsClaimdocuments = await prismaProgest.claimdocuments.findMany({
        where: {
          transactionno: { in: transactionnolist },
        },
        select: {
          refid: true,
          transactionno: true,
          hn: true,
          vn: true,
          documentname: true,
          filepath: true,
        },
      });

      // 1. จัดกลุ่มตาม refid, transactionno, hn, vn
      const groupedDocuments = RecordsClaimdocuments.reduce((acc, doc) => {
        const key = `${doc.refid}|${doc.transactionno}|${doc.hn}|${doc.vn}`;
        if (!acc[key]) {
          acc[key] = {
            refid: doc.refid,
            transactionno: doc.transactionno,
            hn: doc.hn,
            vn: doc.vn,
            documents: [],
          };
        }
        acc[key].documents.push({
          documentname: doc.documentname,
          filepath: doc.filepath,
        });
        return acc;
      }, {} as Record<string, {
        refid: string,
        transactionno: string,
        hn: string,
        vn: string,
        documents: { documentname: string, filepath: string }[]
      }>);

      const groupedArray = Object.values(groupedDocuments);

      // กำหนดค่าคงที่สำหรับ body
      const xUsername = AIA_APIHopitalUsername;
      const xHospitalCode = await this.utilsService.EncryptAESECB(AIA_APIHospitalCode, AIA_APISecretkey);
      const xInsurerCode = 13;
      const xElectronicSignature = '';
      const xDataJsonType = 3;
      const body_DataJson = {};
      const invoiceNumber = '';

      // 2. สร้าง array ของ body ตาม group พร้อมเข้ารหัสเอกสาร
      const resultBodyArray = [];

      for (const group of groupedArray) {
        const AttachDocList: ResultAttachDocListInfoDto[] = [];

        for (const doc of group.documents) {
          // สร้าง object สำหรับดึงข้อมูลไฟล์
          const QueryCreateClaimDocumentBody = {
            VN: group.vn,
            DocumentName: doc.documentname,
            InsurerCode: 13,
            Runningdocument: null,
          };

          const documentData = await this.utilsService.getDocumentByDocname(QueryCreateClaimDocumentBody);
          //console.log(documentData)
          if (documentData !== "" && documentData.base64) {
            // สมมติว่า base64 เป็น string หรือ array แล้วแต่กรณี
            const base64data = typeof documentData.base64 === 'string'
              ? documentData.base64
              : Array.isArray(documentData.base64)
                ? documentData.base64.join('')
                : '';

            const EncryptDocument = await this.utilsService.EncryptAESECB(base64data, AIA_APISecretkey);
            AttachDocList.push({
              Base64Data: EncryptDocument,
              DocName: doc.documentname,
            });
          } else {
            // กรณี documentData ว่าง หรือไม่มี base64
            console.log('No document data found or invalid format.');
          }
        }

        resultBodyArray.push({
          RefId: group.refid,
          TransactionNo: group.transactionno,
          Username: xUsername,
          HospitalCode: xHospitalCode,
          InsurerCode: xInsurerCode,
          ElectronicSignature: xElectronicSignature,
          DataJsonType: xDataJsonType,
          DataJson: body_DataJson,
          InvoiceNumber: invoiceNumber,
          AttachDocList: AttachDocList,
        });
       
      }
      for (const body of resultBodyArray) {
         const headers = {
          'Content-Type': API_CONTENTTYPE,
          'Ocp-Apim-Subscription-Key': AIA_APISubscription,
          'Apim-Auth-Secure-Token': ObjAccessTokenKey
        };
        const responsefromAIA = await lastValueFrom(
          this.httpService
            .post(apiURL, resultBodyArray[0], { headers })
            .pipe(
              map((response) => response.data), // Return only the data part of the response
              catchError((error) => {
                console.error('Error from AIA API:', error.response?.data || error.message);
                throw new Error('Failed to call AIA API');
              })
            )
        );

        console.log(responsefromAIA);
      }
      return resultBodyArray
      // จากนี้สามารถส่ง resultBodyArray ไปยัง API หรือประมวลผลต่อได้ตามต้องการ

    } catch (error) { console.log(error) }
  }
  async Resendbillingsubmission2(queryResendBillingSubmissionBodyDto: QueryResendBillingSubmissionBodyDto) {
    //let xResultInfo;
    try {

      const RequesetBody = {
        xIdFrom: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.IdFrom,
        xIdTo: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.IdTo,
        xTransactionNo: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.TransactionNo,
        xclaimnumber: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.Claimnumber,
        xbatchnumber: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.Batchnumber,
      };

      const queryxIdFrom = RequesetBody.xIdFrom;
      const queryxIdTo = RequesetBody.xIdTo;
      const queryxTransactionNo = RequesetBody.xTransactionNo;
      const queryxclaimnumber = RequesetBody.xclaimnumber;
      const queryxbatchnumber = RequesetBody.xbatchnumber;

      const QueryRequestBillingsubmission = {
        ...(queryxIdFrom && queryxIdTo ? { id: { gte: queryxIdFrom, lte: queryxIdTo } } : {}),
        ...(queryxTransactionNo ? { transaction_no: queryxTransactionNo } : {}),
        ...(queryxclaimnumber ? { claimnumber: queryxclaimnumber } : {}),
        ...(queryxbatchnumber ? { batchnumber: queryxbatchnumber } : {}),
      };

      if (QueryRequestBillingsubmission) {
        const whereConditions = Object.fromEntries(
          Object.entries(QueryRequestBillingsubmission).filter(([, value]) => value !== null && value !== undefined)
        );

        const fileRecordsRequestBillingsubmission = await prismaProgest.temp_request_billingsubmission.findMany({
          where: whereConditions,
        });

        if (fileRecordsRequestBillingsubmission && fileRecordsRequestBillingsubmission.length > 0) {
          const transactionNos = fileRecordsRequestBillingsubmission.map(record => record.transaction_no);

          const fileRecordsTransactionclaim = await prismaProgest.transactionclaim.findMany({
            where: {
              transactionno: { in: transactionNos },
            },
          });

          const transactionNosInClaim = fileRecordsTransactionclaim.map(record => record.transactionno);

          const missingTransactions = transactionNos.filter(no => !transactionNosInClaim.includes(no));
          if (missingTransactions.length > 0) {
            console.log("พบ transaction_no ที่ไม่มีใน transactionclaim:", missingTransactions);
          } else {
            const fileRecordsClaimdocuments = await prismaProgest.claimdocuments.findMany({
              where: {
                transactionno: { in: transactionNos },
              },
              select: {
                refid: true,
                transactionno: true,
                hn: true,
                vn: true,
                documentname: true,
                filepath: true,
              },
            });

            if (fileRecordsClaimdocuments.length > 0) {
              // จัดกลุ่ม claimdocuments ตาม transactionno
              const documentsByTransaction = fileRecordsClaimdocuments.reduce((acc, doc) => {
                if (!acc[doc.transactionno]) {
                  acc[doc.transactionno] = [];
                }
                acc[doc.transactionno].push(doc);
                return acc;
              }, {} as Record<string, typeof fileRecordsClaimdocuments>);

              // ประมวลผลเอกสารทีละ transactionNo
              const finalResult = await Promise.all(
                Object.entries(documentsByTransaction).map(async ([transactionNo, docs]) => {
                  // ดึงและเข้ารหัสเอกสารทีละตัวสำหรับ transaction นี้
                  const getDocumentsResults = await Promise.all(
                    docs.map(async (doc) => {
                      const QueryCreateClaimDocumentBody = {
                        VN: doc.vn,
                        DocumentName: doc.documentname,
                        InsurerCode: 13,
                        Runningdocument: null,
                      };

                      const documentData = await this.utilsService.getDocumentByDocname(QueryCreateClaimDocumentBody);

                      if (documentData && documentData.base64) {
                        return {
                          filename: documentData.filename || doc.documentname || "unknown",
                          base64: documentData.base64,
                        };
                      } else {
                        return null;
                      }
                    })
                  );

                  const filteredDocuments = getDocumentsResults.filter(
                    (d): d is { filename: string; base64: string } => !!d
                  );

                  // เข้ารหัสเอกสารและเก็บในตัวแปร newResultAttachDocListInfoDto
                  let newResultAttachDocListInfoDto: ResultAttachDocListInfoDto[] = [];
                  newResultAttachDocListInfoDto = await Promise.all(
                    filteredDocuments.map(async (doc) => {
                      const EncryptDocument = await this.utilsService.EncryptAESECB(doc.base64, AIA_APISecretkey);
                      return {
                        Base64Data: EncryptDocument,
                        DocName: doc.filename,
                      };
                    })
                  );
                  const ObjAccessToken = await this.utilsService.requestAccessToken_AIA();
                  const ObjAccessTokenKey = ObjAccessToken.accessTokenKey
                  const apiURL = `${AIA_APIURL}/SmartClaim/submitBilling`;
                  const xUsername = AIA_APIHopitalUsername;
                  const xHospitalCode = await this.utilsService.EncryptAESECB(AIA_APIHospitalCode, AIA_APISecretkey);
                  const xInsurerCode = 13
                  const xElectronicSignature = '';
                  const xDataJsonType = 3;

                  const body_DataJson = {}
                  const body = {
                    RefId: '',
                    TransactionNo: transactionNosInClaim,
                    Username: xUsername,
                    HospitalCode: xHospitalCode,
                    InsurerCode: xInsurerCode,
                    ElectronicSignature: xElectronicSignature,
                    DataJsonType: xDataJsonType,
                    DataJson: body_DataJson,
                    InvoiceNumber: '', //RequesetBody.xInvoiceNumber,
                    AttachDocList: newResultAttachDocListInfoDto
                  };
                  console.log("----->>>");
                  console.log(body);
                  console.log("<<<-----");
                })
              );

              // สุดท้ายเก็บข้อมูลในตัวแปร body (หรือส่งต่อไปใช้งาน)



            }
          }
        }
      }



      let tempdto: any
      return tempdto
    } catch (error) {
      console.log(error)
    }


  }
  async ResendbillingsubmissionBK(queryResendBillingSubmissionBodyDto: QueryResendBillingSubmissionBodyDto) {
    //let xResultInfo;
    try {

      const RequesetBody = {
        xIdFrom: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.IdFrom,
        xIdTo: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.IdTo,
        xTransactionNo: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.TransactionNo,
        xclaimnumber: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.Claimnumber,
        xbatchnumber: queryResendBillingSubmissionBodyDto.RequestBillingsubmissionInfo.Batchnumber,
      }
      const queryxIdFrom = RequesetBody.xIdFrom;
      const queryxIdTo = RequesetBody.xIdTo;
      const queryxTransactionNo = RequesetBody.xTransactionNo;
      const queryxclaimnumber = RequesetBody.xclaimnumber;
      const queryxbatchnumber = RequesetBody.xbatchnumber;
      const QueryRequestBillingsubmission = {

        ...(queryxIdFrom && queryxIdTo ? { id: { gte: queryxIdFrom, lte: queryxIdTo } } : {}),
        ...(queryxTransactionNo ? { transaction_no: queryxTransactionNo } : {}),
        ...(queryxclaimnumber ? { claimnumber: queryxclaimnumber } : {}),
        ...(queryxbatchnumber ? { batchnumber: queryxbatchnumber } : {}),
      };

      if (QueryRequestBillingsubmission) {
        const whereConditions = Object.fromEntries(
          Object.entries(QueryRequestBillingsubmission).filter(([, value]) => value !== null && value !== undefined)
        );
        const fileRecordsRequestBillingsubmission = await prismaProgest.temp_request_billingsubmission.findMany({
          where: whereConditions
        });
        //console.log(fileRecordsRequestBillingsubmission)
        if (fileRecordsRequestBillingsubmission) {
          const transactionNos = fileRecordsRequestBillingsubmission.map(record => record.transaction_no);
          //console.log(transactionNos)
          const fileRecordsTransactionclaim = await prismaProgest.transactionclaim.findMany({
            where: {
              transactionno: { in: transactionNos },
            },
          });
          const transactionNosInClaim = fileRecordsTransactionclaim.map(record => record.transactionno);
          const missingTransactions = transactionNos.filter(no => !transactionNosInClaim.includes(no));
          if (missingTransactions.length > 0) {
            console.log("พบ transaction_no ที่ไม่มีใน transactionclaim:", missingTransactions);
          } else {
            const fileRecordsClaimdocuments = await prismaProgest.claimdocuments.findMany({
              where: {
                transactionno: { in: transactionNos },
              },
              select: {
                refid: true,
                transactionno: true,
                hn: true,
                vn: true,
                documentname: true,
                filepath: true,
              },
            });
            if (fileRecordsClaimdocuments.length > 0) {
              const getDocumentsResults = await Promise.all(
                fileRecordsClaimdocuments.map(async (doc) => {
                  const QueryCreateClaimDocumentBody = {
                    VN: doc.vn,
                    DocumentName: doc.documentname,
                    InsurerCode: 13,
                    Runningdocument: null,
                  };

                  const documentData = await this.utilsService.getDocumentByDocname(QueryCreateClaimDocumentBody);

                  if (documentData && documentData.base64) {
                    return {
                      filename: documentData.filename || doc.documentname || "unknown",
                      base64: documentData.base64,
                    };
                  } else {
                    return null;
                  }
                })
              );
              const filteredDocuments = getDocumentsResults.filter((d): d is { filename: string; base64: string } => !!d);

              // ใช้ต่อกับ EncryptAESECB ได้เลย
              let newResultAttachDocListInfoDto: ResultAttachDocListInfoDto[] = [];
              newResultAttachDocListInfoDto = await Promise.all(
                filteredDocuments.map(async (doc) => {
                  const EncryptDocument = await this.utilsService.EncryptAESECB(doc.base64, AIA_APISecretkey);
                  return {
                    Base64Data: EncryptDocument,
                    DocName: doc.filename,
                  };
                })
              );

              //console.log("Encrypted documents:", newResultAttachDocListInfoDto);
              const body = {
                // RefId: RequesetBody.xRefId,
                TransactionNo: transactionNosInClaim,
                // Username: xUsername,
                // HospitalCode: xHospitalCode,
                // InsurerCode: xInsurerCode,
                // ElectronicSignature: xElectronicSignature,
                // DataJsonType: xDataJsonType,
                // DataJson: body_DataJson,
                // InvoiceNumber: RequesetBody.xInvoiceNumber,
                AttachDocList: newResultAttachDocListInfoDto
              };
              console.log('----->>>')
              console.log(body)
              console.log('<<<----->>>')

            }
            /////
          }
        }
      }


      let tempdto: any


      return tempdto
    } catch (error) {
      console.log(error)
    }


  }
  addFormatHTTPStatus(data: HttpMessageDto, inputstatusCode: number, inputmessage: string, inputerror: string): void {
    if (inputstatusCode !== 200) {
      if (data) {
        data.statusCode = inputstatusCode
        data.message = inputmessage || ''
        data.error = inputerror || ''
      }
    }
    else {
      if (data) {
        data.statusCode = 200
        data.message = 'success'
        data.error = ''
      }
    }

  }

}
